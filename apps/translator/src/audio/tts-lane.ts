// Carril de TTS de un idioma (plan B §B05, BRIEFING §8.5–§8.6):
// - cola ordenada por `seq`; el audio se empuja a la pista ESTRICTAMENTE en orden;
// - máximo 2 síntesis en vuelo: se sintetiza k+1 mientras suena k, para que el TTFB no se sume a cada segmento;
// - mide el TTFB (`rg_tts_ttfb_ms`), la duración real y `plannedStartMs` (cuándo empieza a sonar en el worker);
// - reintento inmediato una vez por segmento (si aún no ha sonado nada de él); si vuelve a fallar → `degraded`:
//   los segmentos salen sin voz (solo subtítulo) y se sondea el motor con espera 1, 2, 4… hasta 60 s;
// - B07: recorte de silencios por segmento (`trimKeepMs`) y resincronización (`resync`: se vacía todo y lo pendiente
//   sale como `skipped`).
import type { TargetLang } from '@radioguia/contracts';
import { SilenceTrimmer } from '@radioguia/pipeline';
import type { TtsEngine } from '../engines/types';

export const MAX_IN_FLIGHT = 2;
const PROBE_BACKOFF_MS = [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000];
/** Estimación de duración de lo que aún no se ha sintetizado: ≈ 15 caracteres por segundo (como el MockTts). */
const EST_CHARS_PER_SEC = 15;

const estimateMs = (s: { text: string; speed: number }): number => (s.text.length / EST_CHARS_PER_SEC / s.speed) * 1000;

/** Donde suena el audio: `LangPublisher` lo cumple. */
export interface AudioSink {
  enqueue(pcm: Int16Array, sampleRate: number): void;
  endSegment(): void;
  queuedMs(): number;
  /** Vacía la pista (resincronización). */
  clear?(): void;
}

export interface LaneSegment {
  seq: number;
  text: string;
  speed: number;
  /** Silencio máximo en cada borde (ms); null/undefined = sin recorte (BRIEFING §8.5, N1–N3). */
  trimKeepMs?: number | null;
}

export type LaneResult<S extends LaneSegment> =
  | { segment: S; ok: true; plannedStartMs: number; durationMs: number; ttfbMs: number; attempts: number }
  | {
      segment: S;
      ok: false;
      reason: 'tts_failed' | 'degraded' | 'cancelled' | 'skipped';
      error?: string;
      attempts: number;
    };

export interface TtsLaneOptions<S extends LaneSegment> {
  lang: TargetLang;
  tts: TtsEngine;
  sink: AudioSink;
  voice: string;
  now?: () => number;
  maxInFlight?: number;
  onResult: (r: LaneResult<S>) => void;
  onTtfb?: (ms: number) => void;
  onModeChange?: (mode: 'normal' | 'degraded') => void;
  /** Para tests: temporizadores de la sonda de recuperación. */
  probeBackoffMs?: readonly number[];
}

interface Job<S extends LaneSegment> {
  segment: S;
  /** Audio recibido aún no empujado (el segmento no es el primero de la cola). */
  buffered: Int16Array[];
  bufferedSamples: number;
  started: boolean;
  /** true en cuanto se empuja algo de este segmento a la pista. */
  pushing: boolean;
  plannedStartMs: number | null;
  samples: number;
  ttfbMs: number | null;
  done: boolean;
  failed: { reason: 'tts_failed' | 'cancelled'; error: string } | null;
  attempts: number;
  abort: AbortController;
  trimmer: SilenceTrimmer | null;
}

export class TtsLane<S extends LaneSegment = LaneSegment> {
  private readonly queue: Job<S>[] = [];
  private mode: 'normal' | 'degraded' = 'normal';
  private probeTimer: NodeJS.Timeout | null = null;
  private probeAttempt = 0;
  private closed = false;
  private idleWaiters: (() => void)[] = [];
  /** Máximo de síntesis simultáneas observado (para las pruebas y métricas). */
  maxObservedInFlight = 0;
  private readonly now: () => number;

  constructor(private readonly opts: TtsLaneOptions<S>) {
    this.now = opts.now ?? Date.now;
  }

  get degraded(): boolean {
    return this.mode === 'degraded';
  }

  get inFlight(): number {
    return this.queue.filter((j) => j.started && !j.done).length;
  }

  get pending(): number {
    return this.queue.length;
  }

  /** Audio pendiente de sonar: la pista + lo ya sintetizado sin empujar + estimación de lo que falta por sintetizar. */
  queuedMs(): number {
    let ms = this.opts.sink.queuedMs();
    const rate = this.opts.tts.sampleRate;
    for (const j of this.queue) {
      if (j.pushing) {
        // Lo ya empujado está en la pista; falta lo que queda por sintetizar de este segmento.
        if (!j.done) ms += Math.max(0, estimateMs(j.segment) - (j.samples * 1000) / rate);
        continue;
      }
      if (j.done && !j.failed) ms += (j.samples * 1000) / rate;
      else ms += Math.max((j.bufferedSamples * 1000) / rate, estimateMs(j.segment));
    }
    return Math.round(ms);
  }

  push(segment: S): void {
    if (this.closed) return;
    if (this.mode === 'degraded') {
      this.opts.onResult({ segment, ok: false, reason: 'degraded', attempts: 0 });
      return;
    }
    const job: Job<S> = {
      segment,
      buffered: [],
      bufferedSamples: 0,
      started: false,
      pushing: false,
      plannedStartMs: null,
      samples: 0,
      ttfbMs: null,
      done: false,
      failed: null,
      attempts: 0,
      abort: new AbortController(),
      trimmer: this.makeTrimmer(segment),
    };
    // Ordenado por seq (normalmente ya llega en orden).
    const at = this.queue.findIndex((j) => j.segment.seq > segment.seq);
    if (at === -1) this.queue.push(job);
    else this.queue.splice(at, 0, job);
    this.schedule();
  }

  /** Espera a que no quede nada en la cola (o a `signal`). */
  async idle(signal?: AbortSignal): Promise<void> {
    if (this.queue.length === 0) return;
    await new Promise<void>((resolve) => {
      this.idleWaiters.push(resolve);
      signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  }

  /**
   * Resincronizar (N4, BRIEFING §8.5): se vacía la pista y la cola; todo lo que no ha terminado de sonar sale como
   * `skipped` (su subtítulo sí se muestra). El siguiente `push` empieza en una pista vacía.
   */
  resync(): number {
    const dropped = this.queue.splice(0);
    for (const j of dropped) {
      j.abort.abort();
      this.opts.onResult({ segment: j.segment, ok: false, reason: 'skipped', attempts: j.attempts });
    }
    this.opts.sink.clear?.();
    this.notifyIdle();
    return dropped.length;
  }

  private makeTrimmer(segment: S): SilenceTrimmer | null {
    const keep = segment.trimKeepMs;
    return keep === null || keep === undefined
      ? null
      : new SilenceTrimmer({ sampleRate: this.opts.tts.sampleRate, keepMs: keep });
  }

  /** Cancela todo lo pendiente (pausa, resincronización, fin). Los cancelados salen como `cancelled`. */
  cancelAll(): void {
    for (const j of this.queue.splice(0)) {
      j.abort.abort();
      this.opts.onResult({ segment: j.segment, ok: false, reason: 'cancelled', attempts: j.attempts });
    }
    this.notifyIdle();
  }

  close(): void {
    this.closed = true;
    this.cancelAll();
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.probeTimer = null;
  }

  private schedule(): void {
    for (const j of this.queue) {
      if (this.inFlight >= (this.opts.maxInFlight ?? MAX_IN_FLIGHT)) break;
      if (!j.started) {
        j.started = true;
        void this.run(j);
      }
    }
    this.maxObservedInFlight = Math.max(this.maxObservedInFlight, this.inFlight);
  }

  private async run(j: Job<S>): Promise<void> {
    const { tts } = this.opts;
    while (!j.done) {
      j.attempts += 1;
      const t0 = this.now();
      try {
        for await (const chunk of tts.synthesize(j.segment.text, {
          lang: this.opts.lang,
          voice: this.opts.voice,
          speed: j.segment.speed,
          signal: j.abort.signal,
        })) {
          if (j.abort.signal.aborted) break;
          if (j.ttfbMs === null) {
            j.ttfbMs = this.now() - t0;
            this.opts.onTtfb?.(j.ttfbMs);
          }
          this.onChunk(j, chunk);
        }
        if (j.abort.signal.aborted) j.failed = { reason: 'cancelled', error: 'cancelado' };
        else {
          const tail = j.trimmer?.end();
          if (tail && tail.length > 0) this.emit(j, tail);
        }
        j.done = true;
      } catch (err) {
        const msg = (err as Error).message;
        // Reintento inmediato una sola vez, y solo si aún no ha sonado nada de este segmento.
        if (j.attempts < 2 && !j.pushing && !j.abort.signal.aborted) {
          j.buffered = [];
          j.bufferedSamples = 0;
          j.samples = 0;
          j.ttfbMs = null;
          j.trimmer = this.makeTrimmer(j.segment);
          continue;
        }
        j.failed = { reason: 'tts_failed', error: msg };
        j.done = true;
      }
    }
    this.advance();
  }

  private onChunk(j: Job<S>, raw: Int16Array): void {
    const chunk = j.trimmer ? j.trimmer.push(raw) : raw;
    if (chunk.length > 0) this.emit(j, chunk);
  }

  private emit(j: Job<S>, chunk: Int16Array): void {
    j.samples += chunk.length;
    if (this.queue[0] === j) {
      this.pushToSink(j, chunk);
    } else {
      j.buffered.push(chunk);
      j.bufferedSamples += chunk.length;
    }
  }

  private pushToSink(j: Job<S>, chunk: Int16Array): void {
    if (!j.pushing) {
      j.pushing = true;
      j.plannedStartMs = this.now() + this.opts.sink.queuedMs();
    }
    this.opts.sink.enqueue(chunk, this.opts.tts.sampleRate);
  }

  /** Saca de la cabeza los segmentos terminados, en orden, y pasa el siguiente a "sonando". */
  private advance(): void {
    while (this.queue.length > 0) {
      const head = this.queue[0] as Job<S>;
      // El nuevo primero vuelca lo que ya tenía sintetizado.
      if (head.buffered.length > 0 && !head.failed) {
        for (const c of head.buffered.splice(0)) this.pushToSink(head, c);
        head.bufferedSamples = 0;
      }
      if (!head.done) break;
      this.queue.shift();
      this.finish(head);
    }
    if (!this.closed) this.schedule();
    if (this.queue.length === 0) this.notifyIdle();
  }

  private finish(j: Job<S>): void {
    if (j.pushing) this.opts.sink.endSegment();
    if (j.failed?.reason === 'cancelled') {
      this.opts.onResult({ segment: j.segment, ok: false, reason: 'cancelled', attempts: j.attempts });
      return;
    }
    if (j.failed || j.samples === 0 || j.plannedStartMs === null) {
      this.opts.onResult({
        segment: j.segment,
        ok: false,
        reason: 'tts_failed',
        error: j.failed?.error ?? 'sin audio',
        attempts: j.attempts,
      });
      if (j.failed) this.degrade();
      return;
    }
    this.opts.onResult({
      segment: j.segment,
      ok: true,
      plannedStartMs: Math.round(j.plannedStartMs),
      durationMs: Math.round((j.samples * 1000) / this.opts.tts.sampleRate),
      ttfbMs: j.ttfbMs ?? 0,
      attempts: j.attempts,
    });
  }

  private degrade(): void {
    if (this.mode === 'degraded') return;
    this.mode = 'degraded';
    this.opts.onModeChange?.('degraded');
    // Lo que quedaba en cola ya no va a sonar: sale como subtítulo.
    for (const j of this.queue.splice(0)) {
      j.abort.abort();
      this.opts.onResult({ segment: j.segment, ok: false, reason: 'degraded', attempts: j.attempts });
    }
    this.probeAttempt = 0;
    this.scheduleProbe();
  }

  private scheduleProbe(): void {
    if (this.closed) return;
    const backoff = this.opts.probeBackoffMs ?? PROBE_BACKOFF_MS;
    const wait = backoff[Math.min(this.probeAttempt, backoff.length - 1)] ?? 60_000;
    this.probeTimer = setTimeout(() => void this.probe(), wait);
    this.probeTimer.unref?.();
  }

  /** Sonda de recuperación: una síntesis corta. Si da audio, el idioma vuelve a `normal` sin intervención. */
  private async probe(): Promise<void> {
    this.probeTimer = null;
    if (this.closed || this.mode !== 'degraded') return;
    try {
      await this.opts.tts.warm(this.opts.lang);
      let got = false;
      for await (const c of this.opts.tts.synthesize('ok', {
        lang: this.opts.lang,
        voice: this.opts.voice,
        speed: 1,
      })) {
        if (c.length > 0) got = true;
      }
      if (!got) throw new Error('sin audio');
      this.mode = 'normal';
      this.opts.onModeChange?.('normal');
    } catch {
      this.probeAttempt += 1;
      this.scheduleProbe();
    }
  }

  private notifyIdle(): void {
    for (const w of this.idleWaiters.splice(0)) w();
  }
}
