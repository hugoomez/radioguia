// Pistas tr-{lang} (BRIEFING §6.6): una AudioSource(48000, 1) + LocalAudioTrack por idioma, publicadas al arrancar.
// Cola propia de tramas de 10 ms (480 muestras) que se empuja en tiempo real; `queuedMs()` y `clear()`.
import {
  AudioFrame,
  AudioSource,
  LocalAudioTrack,
  type LocalTrackPublication,
  type Room,
  TrackPublishOptions,
  TrackSource,
} from '@livekit/rtc-node';
import { type TargetLang, TRACK } from '@radioguia/contracts';
import { createResampler, type Resampler } from '../audio/resample';

export const OUT_SAMPLE_RATE = 48000;
export const OUT_FRAME_MS = 10;
export const OUT_FRAME_SAMPLES = (OUT_SAMPLE_RATE * OUT_FRAME_MS) / 1000;
/**
 * Audio ya listo que la pista guarda por delante. Con 100 ms, cualquier parada del bucle de eventos más larga (en Fly
 * llegaron a 1,2 s) vaciaba la pista y la voz se oía entrecortada. No añade retraso: solo se adelanta lo que ya está
 * sintetizado, y `clear()` lo vacía igual de rápido (DECISIONS B25).
 */
export const SOURCE_QUEUE_MS = 1000;

/** Trocea PCM a 48 kHz en tramas de 10 ms, guardando el resto entre llamadas. */
export class FrameQueue {
  private readonly frames: Int16Array[] = [];
  private rest: Int16Array = new Int16Array(0);

  push(pcm: Int16Array): void {
    let buf = pcm;
    if (this.rest.length > 0) {
      buf = new Int16Array(this.rest.length + pcm.length);
      buf.set(this.rest);
      buf.set(pcm, this.rest.length);
    }
    let pos = 0;
    for (; pos + OUT_FRAME_SAMPLES <= buf.length; pos += OUT_FRAME_SAMPLES) {
      this.frames.push(buf.slice(pos, pos + OUT_FRAME_SAMPLES));
    }
    this.rest = buf.slice(pos);
  }

  /** Completa la última trama con silencio (fin de un segmento). */
  flush(): void {
    if (this.rest.length === 0) return;
    const last = new Int16Array(OUT_FRAME_SAMPLES);
    last.set(this.rest);
    this.frames.push(last);
    this.rest = new Int16Array(0);
  }

  shift(): Int16Array | undefined {
    return this.frames.shift();
  }

  /** Tramas completas listas para enviar (el resto de < 10 ms espera a más audio o al fin del segmento). */
  get frameCount(): number {
    return this.frames.length;
  }

  get queuedMs(): number {
    return this.frames.length * OUT_FRAME_MS + (this.rest.length * 1000) / OUT_SAMPLE_RATE;
  }

  clear(): void {
    this.frames.length = 0;
    this.rest = new Int16Array(0);
  }
}

export class LangPublisher {
  private readonly queue = new FrameQueue();
  private pumping = false;
  private closed = false;
  private publication: LocalTrackPublication | null = null;
  private readonly resamplers = new Map<number, Resampler>();
  private idleWaiters: (() => void)[] = [];
  readonly source = new AudioSource(OUT_SAMPLE_RATE, 1, SOURCE_QUEUE_MS);
  readonly track: LocalAudioTrack;

  constructor(readonly lang: TargetLang) {
    this.track = LocalAudioTrack.createAudioTrack(TRACK.translated(lang), this.source);
  }

  async publish(room: Room): Promise<void> {
    this.publication =
      (await room.localParticipant?.publishTrack(
        this.track,
        // RED: cada paquete lleva también el anterior; en datos móviles una pérdida suelta no se oye.
        new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE, red: true, dtx: false }),
      )) ?? null;
  }

  /** Encola PCM mono a `sampleRate` (se re-muestrea a 48 kHz si hace falta). */
  enqueue(pcm: Int16Array, sampleRate = OUT_SAMPLE_RATE): void {
    if (this.closed || pcm.length === 0) return;
    if (sampleRate === OUT_SAMPLE_RATE) {
      this.queue.push(pcm);
    } else {
      let rs = this.resamplers.get(sampleRate);
      if (!rs) {
        rs = createResampler(sampleRate, OUT_SAMPLE_RATE);
        this.resamplers.set(sampleRate, rs);
      }
      for (const out of rs.push(pcm)) this.queue.push(out);
    }
    void this.pump();
  }

  /** Marca el final de un segmento: vacía re-muestreadores y completa la última trama. */
  endSegment(): void {
    for (const rs of this.resamplers.values()) for (const out of rs.flush()) this.queue.push(out);
    this.queue.flush();
    void this.pump();
  }

  /** Audio pendiente de sonar: la cola propia más el búfer nativo de la AudioSource. */
  queuedMs(): number {
    return Math.round(this.queue.queuedMs + this.source.queuedDuration);
  }

  clear(): void {
    this.queue.clear();
    this.source.clearQueue();
  }

  /** Espera a que la cola quede vacía (o a `signal`). */
  async drained(signal?: AbortSignal): Promise<void> {
    if (this.queuedMs() === 0 && !this.pumping) return;
    await new Promise<void>((resolve) => {
      this.idleWaiters.push(resolve);
      signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  }

  async close(room: Room | null): Promise<void> {
    this.closed = true;
    this.clear();
    const sid = this.publication?.sid;
    if (room && sid) await room.localParticipant?.unpublishTrack(sid).catch(() => undefined);
    await this.source.close().catch(() => undefined);
    for (const rs of this.resamplers.values()) rs.close();
    this.resamplers.clear();
    for (const w of this.idleWaiters.splice(0)) w();
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      for (;;) {
        if (this.closed) break;
        const frame = this.queue.shift();
        if (!frame) break;
        // captureFrame espera cuando el búfer nativo (100 ms) está lleno: así se empuja en tiempo real.
        await this.source.captureFrame(new AudioFrame(frame, OUT_SAMPLE_RATE, 1, OUT_FRAME_SAMPLES));
      }
      if (!this.closed) await this.source.waitForPlayout();
    } catch {
      // la fuente se cerró a mitad: nada que hacer
    } finally {
      this.pumping = false;
    }
    // Solo si hay tramas completas: con un resto de < 10 ms esto era un bucle de microtareas que congelaba el worker
    // entero (waitForPlayout vuelve al instante con la fuente vacía). El resto sale con el siguiente enqueue/endSegment.
    if (this.queue.frameCount > 0 && !this.closed) {
      void this.pump();
      return;
    }
    for (const w of this.idleWaiters.splice(0)) w();
  }
}
