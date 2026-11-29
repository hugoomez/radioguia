// E/S real de una sesión: sala LiveKit + flujos de STT (1 `es` + N destinos) + TTS + pistas tr-{lang}.
// B02 cierra segmentos en el endpoint del motor; el segmentador (B03) y el control de retraso (B07) llegan después.
import type { Room } from '@livekit/rtc-node';
import {
  type CaptionEvent,
  type Lang,
  LIMITS,
  type StartSessionRequest,
  type StatusEvent,
  type TargetLang,
} from '@radioguia/contracts';
import type { Engines } from '../engines';
import type { SttTokens, SttTranslateStream } from '../engines/types';
import { GuideAudioInput } from '../livekit/audio-in';
import { RoomData } from '../livekit/data';
import { ListenerCounter } from '../livekit/listeners';
import { LangPublisher } from '../livekit/publishers';
import { joinRoom, leaveRoom } from '../livekit/room';
import type { Logger } from '../log';
import type { Metrics } from '../metrics/registry';
import type { IoSnapshot, IoSummary, SessionIo, SessionIoContext, SessionState } from './TourSession';

export const PARTIAL_THROTTLE_MS = 120;
export const STATUS_INTERVAL_MS = 1000;
const LAG_WINDOW_MS = 60_000;

export interface LiveKitIoOptions {
  req: StartSessionRequest;
  log: Logger;
  metrics: Metrics;
  engines: Engines;
  uplinkMs: number;
  defaultVoice?: string | undefined;
  now?: () => number;
}

/** Un subtítulo en construcción para un idioma (texto confirmado + provisional + tiempos del original). */
class OpenSegment {
  seq = 0;
  finalText = '';
  pendingText = '';
  srcStartMs: number | null = null;
  srcEndMs: number | null = null;
  lastPartialAt = 0;
  partialTimer: NodeJS.Timeout | null = null;

  get text(): string {
    return (this.finalText + this.pendingText).trim().slice(0, LIMITS.captionMaxChars);
  }

  reset(): void {
    this.seq += 1;
    this.finalText = '';
    this.pendingText = '';
    this.srcStartMs = null;
    this.srcEndMs = null;
    if (this.partialTimer) clearTimeout(this.partialTimer);
    this.partialTimer = null;
  }
}

interface LangPipe {
  lang: TargetLang;
  stream: SttTranslateStream | null;
  streamStartWallMs: number | null;
  seg: OpenSegment;
  publisher: LangPublisher;
  /** Síntesis en serie: cada segmento espera al anterior. */
  ttsChain: Promise<void>;
  ttsAbort: AbortController;
  lags: { atMs: number; lagMs: number }[];
  lastLagMs: number;
  lagMaxMs: number;
  segments: number;
  ttsMs: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
}

export class LiveKitIo implements SessionIo {
  private room: Room | null = null;
  private data: RoomData | null = null;
  private guide: GuideAudioInput | null = null;
  private listeners: ListenerCounter | null = null;
  private ctx: SessionIoContext | null = null;
  private esStream: SttTranslateStream | null = null;
  private esStreamStartWallMs: number | null = null;
  private readonly esSeg = new OpenSegment();
  private readonly pipes = new Map<TargetLang, LangPipe>();
  private statusTimer: NodeJS.Timeout | null = null;
  private lastStatus: Promise<unknown> = Promise.resolve();
  private sessionPaused = false;
  private micActive = false;
  private speakingMs = 0;
  private readonly now: () => number;
  private readonly log: Logger;

  constructor(private readonly opts: LiveKitIoOptions) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log.child({ sessionId: opts.req.sessionId });
  }

  private get ttsEnabled(): boolean {
    return !this.opts.req.limits.captionsOnly;
  }

  async connect(ctx: SessionIoContext): Promise<void> {
    this.ctx = ctx;
    const { req } = this.opts;
    const room = await joinRoom(req.livekit);
    this.room = room;
    this.log.info({ room: room.name }, 'conectado a la sala');

    // Pistas tr-{lang} publicadas al arrancar (silencio hasta que haya voz) para que la suscripción sea inmediata.
    for (const lang of req.targetLangs) {
      const publisher = new LangPublisher(lang);
      await publisher.publish(room);
      this.pipes.set(lang, {
        lang,
        stream: null,
        streamStartWallMs: null,
        seg: new OpenSegment(),
        publisher,
        ttsChain: Promise.resolve(),
        ttsAbort: new AbortController(),
        lags: [],
        lastLagMs: 0,
        lagMaxMs: 0,
        segments: 0,
        ttsMs: 0,
      });
    }

    // Flujos de STT: `es` (subtítulos en español) + uno por destino.
    const base = { sampleRate: 16000 as const, glossary: req.glossary, context: req.tourContext };
    this.esStream = await this.opts.engines.stt.open({ ...base, targetLang: null });
    this.esStream.on('tokens', (t) => this.onEsTokens(t));
    this.esStream.on('error', (e) => this.onEngineError('es', e.engine, e.code, e.message));
    for (const pipe of this.pipes.values()) {
      const stream = await this.opts.engines.stt.open({ ...base, targetLang: pipe.lang });
      stream.on('tokens', (t) => this.onTargetTokens(pipe, t));
      stream.on('error', (e) => this.onEngineError(pipe.lang, e.engine, e.code, e.message));
      pipe.stream = stream;
    }

    this.data = new RoomData(room, this.log);
    this.data.listen({
      onControl: (cmd) => {
        this.log.info({ action: cmd.action }, 'control del guía');
        if (cmd.action === 'flush') this.flushAudio();
        else ctx.control(cmd.action);
      },
      onFlag: () => ctx.flag(),
    });
    this.listeners = new ListenerCounter(room, () => this.publishStatusNow());
    this.listeners.start();
    this.guide = new GuideAudioInput(
      room,
      {
        onAudio: (pcm, wallMs) => this.onAudio(pcm, wallMs),
        onMicChange: (active) => this.onMicChange(active),
      },
      this.log,
    );
    this.guide.start();
    this.statusTimer = setInterval(() => this.publishStatusNow(), STATUS_INTERVAL_MS);
  }

  async prewarm(): Promise<void> {
    await Promise.allSettled(this.opts.req.targetLangs.map((l) => this.opts.engines.tts.warm(l)));
  }

  pause(): void {
    this.sessionPaused = true;
    this.syncStreams();
  }

  resume(): void {
    this.sessionPaused = false;
    this.syncStreams();
  }

  stateChanged(_state: SessionState): void {
    this.publishStatusNow();
  }

  async drain(signal: AbortSignal): Promise<void> {
    // Se cierra lo que esté abierto y se espera a que suene lo encolado.
    this.closeOpenSegments();
    await Promise.all(
      [...this.pipes.values()].map(async (p) => {
        await Promise.race([p.ttsChain, new Promise((r) => signal.addEventListener('abort', r, { once: true }))]);
        await p.publisher.drained(signal);
      }),
    );
  }

  async disconnect(): Promise<void> {
    if (this.statusTimer) clearInterval(this.statusTimer);
    this.statusTimer = null;
    this.publishStatusNow();
    await this.lastStatus.catch(() => undefined);
    await this.guide?.close();
    for (const p of this.pipes.values()) {
      p.ttsAbort.abort();
      if (p.seg.partialTimer) clearTimeout(p.seg.partialTimer);
      await p.stream?.close().catch(() => undefined);
      await p.publisher.close(this.room);
    }
    if (this.esSeg.partialTimer) clearTimeout(this.esSeg.partialTimer);
    await this.esStream?.close().catch(() => undefined);
    this.listeners?.close();
    this.data?.close();
    if (this.room) await leaveRoom(this.room);
    this.room = null;
    this.log.info({ framesIn: this.guide?.framesIn ?? 0, published: this.data?.published }, 'fuera de la sala');
  }

  snapshot(): IoSnapshot {
    const langs: StatusEvent['langs'] = {};
    const now = this.now();
    for (const p of this.pipes.values()) {
      p.lags = p.lags.filter((l) => now - l.atMs <= LAG_WINDOW_MS);
      const sorted = p.lags.map((l) => l.lagMs).sort((a, b) => a - b);
      const queueMs = p.publisher.queuedMs();
      langs[p.lang] = {
        listeners: this.listeners?.get(p.lang) ?? 0,
        ttsActive: this.ttsEnabled,
        mode: this.ttsEnabled ? 'normal' : 'captions_only',
        lagMs: Math.round(p.lastLagMs),
        lagP50Ms: Math.round(percentile(sorted, 50)),
        lagP95Ms: Math.round(percentile(sorted, 95)),
        queueMs,
        speed: 1,
        speaking: queueMs > 0,
      };
    }
    return {
      guide: this.guide?.state() ?? { connected: false, micPublished: false, speaking: false },
      sourceListeners: this.listeners?.get('es') ?? 0,
      langs,
      speakingSec: Math.round(this.speakingMs / 1000),
    };
  }

  summary(): IoSummary {
    const langs: IoSummary['langs'] = {};
    for (const p of this.pipes.values()) {
      const sorted = p.lags.map((l) => l.lagMs).sort((a, b) => a - b);
      langs[p.lang] = {
        listenersPeak: this.listeners?.peakOf(p.lang) ?? 0,
        lagP50Ms: Math.round(percentile(sorted, 50)),
        lagP95Ms: Math.round(percentile(sorted, 95)),
        lagMaxMs: Math.round(p.lagMaxMs),
        segments: p.segments,
        droppedSegments: 0,
        ttsSeconds: Math.round(p.ttsMs / 100) / 10,
        flags: 0,
      };
    }
    return {
      speakingSec: Math.round(this.speakingMs / 1000),
      sourceListenersPeak: this.listeners?.peakOf('es') ?? 0,
      langs,
    };
  }

  // ---------------------------------------------------------------- entrada

  private onAudio(pcm: Int16Array, wallMs: number): void {
    if (this.sessionPaused || !this.micActive) return;
    if (this.guide?.state().speaking) this.speakingMs += (pcm.length * 1000) / 16000;
    if (this.esStream) {
      this.esStreamStartWallMs ??= wallMs;
      this.esStream.write(pcm);
    }
    for (const p of this.pipes.values()) {
      if (!p.stream) continue;
      p.streamStartWallMs ??= wallMs;
      p.stream.write(pcm);
    }
  }

  private onMicChange(active: boolean): void {
    this.micActive = active;
    this.syncStreams();
    this.publishStatusNow();
  }

  /** Flujos en pausa si el guía pausa o su micro no está activo (BRIEFING §8.2.4). */
  private syncStreams(): void {
    const run = !this.sessionPaused && this.micActive;
    for (const s of [this.esStream, ...[...this.pipes.values()].map((p) => p.stream)]) {
      if (!s) continue;
      if (run) s.resume();
      else s.pause();
    }
  }

  /** De ms del flujo a reloj de pared: se recibió en `start + t`; el guía lo dijo `UPLINK_MS` antes. */
  private toWall(streamStartWallMs: number | null, t: number | null): number | undefined {
    if (streamStartWallMs === null || t === null) return undefined;
    return Math.round(streamStartWallMs + t - this.opts.uplinkMs);
  }

  // ---------------------------------------------------------------- subtítulos

  private applyOriginal(seg: OpenSegment, t: SttTokens, useAsText: boolean): void {
    let pending = '';
    for (const tok of t.original) {
      seg.srcStartMs ??= tok.startMs;
      if (tok.isFinal) {
        seg.srcEndMs = tok.endMs;
        if (useAsText) seg.finalText += tok.text;
      } else if (useAsText) {
        pending += tok.text;
      }
    }
    if (useAsText) seg.pendingText = pending;
  }

  private onEsTokens(t: SttTokens): void {
    const seg = this.esSeg;
    this.applyOriginal(seg, t, true);
    if (t.endpoint) this.finalizeEs();
    else this.schedulePartial('es', seg, this.esStreamStartWallMs);
  }

  private onTargetTokens(pipe: LangPipe, t: SttTokens): void {
    const seg = pipe.seg;
    this.applyOriginal(seg, t, false);
    let pending = '';
    for (const tok of t.translation) {
      if (tok.isFinal) seg.finalText += tok.text;
      else pending += tok.text;
    }
    seg.pendingText = pending;
    if (t.endpoint) this.finalizeTarget(pipe);
    else this.schedulePartial(pipe.lang, seg, pipe.streamStartWallMs);
  }

  /** Parciales: como máximo uno cada 120 ms por idioma; el último siempre sale. */
  private schedulePartial(lang: Lang, seg: OpenSegment, startWall: number | null): void {
    if (!seg.text || seg.partialTimer) return;
    const wait = Math.max(0, seg.lastPartialAt + PARTIAL_THROTTLE_MS - this.now());
    seg.partialTimer = setTimeout(() => {
      seg.partialTimer = null;
      if (!seg.text) return;
      seg.lastPartialAt = this.now();
      void this.publishCaption(this.caption(lang, seg, 'partial', startWall));
    }, wait);
  }

  private caption(
    lang: Lang,
    seg: OpenSegment,
    kind: CaptionEvent['kind'],
    startWall: number | null,
    audio?: CaptionEvent['audio'],
  ): CaptionEvent {
    const srcStartMs = this.toWall(startWall, seg.srcStartMs);
    const srcEndMs = this.toWall(startWall, seg.srcEndMs);
    return {
      v: 1,
      type: 'caption',
      sessionId: this.opts.req.sessionId,
      lang,
      seq: seg.seq,
      kind,
      text: seg.text,
      ...(srcStartMs !== undefined ? { srcStartMs } : {}),
      ...(srcEndMs !== undefined ? { srcEndMs } : {}),
      emittedAtMs: this.now(),
      ...(audio ? { audio } : {}),
    };
  }

  private finalizeEs(): void {
    const seg = this.esSeg;
    seg.finalText += seg.pendingText;
    seg.pendingText = '';
    if (seg.text) void this.publishCaption(this.caption('es', seg, 'final', this.esStreamStartWallMs));
    if (seg.text || seg.srcStartMs !== null) seg.reset();
  }

  private finalizeTarget(pipe: LangPipe): void {
    const seg = pipe.seg;
    seg.finalText += seg.pendingText;
    seg.pendingText = '';
    if (!seg.text) {
      seg.srcStartMs = null;
      seg.srcEndMs = null;
      return;
    }
    // Se congela el segmento: el siguiente parcial usa seq + 1.
    const frozen = Object.assign(new OpenSegment(), {
      seq: seg.seq,
      finalText: seg.finalText,
      srcStartMs: seg.srcStartMs,
      srcEndMs: seg.srcEndMs,
    });
    const startWall = pipe.streamStartWallMs;
    seg.reset();
    pipe.segments += 1;
    this.opts.metrics.segmentsTotal.inc({ lang: pipe.lang, flush_reason: 'endpoint' });
    if (!this.ttsEnabled) {
      void this.publishCaption(this.caption(pipe.lang, frozen, 'final', startWall));
      return;
    }
    pipe.ttsChain = pipe.ttsChain.then(() => this.speak(pipe, frozen, startWall));
  }

  private closeOpenSegments(): void {
    if (this.esSeg.text) this.finalizeEs();
    for (const p of this.pipes.values()) if (p.seg.text) this.finalizeTarget(p);
  }

  // ---------------------------------------------------------------- voz

  private async speak(pipe: LangPipe, seg: OpenSegment, startWall: number | null): Promise<void> {
    const { tts } = this.opts.engines;
    const voice = this.opts.req.voices[pipe.lang] ?? this.opts.defaultVoice ?? 'default';
    const speed = 1;
    const enqueuedAt = this.now();
    let plannedStartMs: number | null = null;
    let samples = 0;
    try {
      for await (const chunk of tts.synthesize(seg.text, {
        lang: pipe.lang,
        voice,
        speed,
        signal: pipe.ttsAbort.signal,
      })) {
        if (plannedStartMs === null) {
          const t = this.now();
          this.opts.metrics.ttsTtfbMs.observe({ lang: pipe.lang, provider: tts.name }, t - enqueuedAt);
          plannedStartMs = t + pipe.publisher.queuedMs();
        }
        pipe.publisher.enqueue(chunk, tts.sampleRate);
        samples += chunk.length;
      }
      pipe.publisher.endSegment();
    } catch (err) {
      this.onEngineError(pipe.lang, tts.name, 'tts_failed', (err as Error).message);
    }
    if (plannedStartMs === null || samples === 0) {
      await this.publishCaption(this.caption(pipe.lang, seg, 'final', startWall));
      return;
    }
    const durationMs = Math.round((samples * 1000) / tts.sampleRate);
    pipe.ttsMs += durationMs;
    const srcEndWall = this.toWall(startWall, seg.srcEndMs);
    if (srcEndWall !== undefined) {
      const lag = Math.max(0, plannedStartMs - srcEndWall);
      pipe.lastLagMs = lag;
      pipe.lagMaxMs = Math.max(pipe.lagMaxMs, lag);
      pipe.lags.push({ atMs: this.now(), lagMs: lag });
      this.opts.metrics.lagMs.observe({ lang: pipe.lang }, lag);
    }
    await this.publishCaption(
      this.caption(pipe.lang, seg, 'final', startWall, {
        plannedStartMs: Math.round(plannedStartMs),
        durationMs,
        speed,
        skipped: false,
      }),
    );
  }

  private flushAudio(): void {
    for (const p of this.pipes.values()) p.publisher.clear();
  }

  // ---------------------------------------------------------------- salida

  private async publishCaption(c: CaptionEvent): Promise<void> {
    await this.data?.publishCaption(c);
  }

  private publishStatusNow(): void {
    if (!this.data || !this.ctx) return;
    const status = this.ctx.status();
    for (const [lang, l] of Object.entries(status.langs)) {
      if (!l) continue;
      this.opts.metrics.queueMs.set({ lang }, l.queueMs);
      this.opts.metrics.listeners.set({ lang }, l.listeners);
      this.opts.metrics.speed.set({ lang }, l.speed);
    }
    this.opts.metrics.listeners.set({ lang: 'es' }, status.sourceListeners);
    const data = this.data;
    this.lastStatus = this.lastStatus.then(() => data.publishStatus(status)).catch(() => undefined);
  }

  private onEngineError(stream: string, engine: string, code: string, message: string): void {
    this.opts.metrics.engineErrorsTotal.inc({ engine, code });
    this.log.warn({ stream, engine, code, message }, 'error de motor');
  }
}
