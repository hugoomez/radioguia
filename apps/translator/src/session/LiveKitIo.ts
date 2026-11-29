// E/S real de una sesión: sala LiveKit + flujos de STT (1 `es` + N destinos) + segmentador (packages/pipeline)
// + carril de TTS por idioma (src/audio/tts-lane.ts) + pistas tr-{lang}. El control de retraso (B07) llega después:
// de momento todo suena a velocidad 1.
import type { Room } from '@livekit/rtc-node';
import {
  type CaptionEvent,
  type Lang,
  LIMITS,
  type StartSessionRequest,
  type StatusEvent,
  type TargetLang,
} from '@radioguia/contracts';
import { createSegmenter, type PartialCaption, type Segment, type Segmenter } from '@radioguia/pipeline';
import { type LaneResult, TtsLane } from '../audio/tts-lane';
import type { Engines } from '../engines';
import type { SttTranslateStream } from '../engines/types';
import { GuideAudioInput } from '../livekit/audio-in';
import { RoomData } from '../livekit/data';
import { ListenerCounter } from '../livekit/listeners';
import { LangPublisher } from '../livekit/publishers';
import { joinRoom, leaveRoom } from '../livekit/room';
import type { Logger } from '../log';
import type { Metrics } from '../metrics/registry';
import { LazyTts, type LazyTtsChange } from './lazy-tts';
import { prewarmTts } from './prewarm';
import type { IoSnapshot, IoSummary, SessionIo, SessionIoContext, SessionState } from './TourSession';

export const STATUS_INTERVAL_MS = 1000;
/** Temporizador del segmentador (regla de silencio y parciales pendientes), BRIEFING §8.4. */
export const SEGMENTER_TICK_MS = 100;
const LAG_WINDOW_MS = 60_000;
/** Voz si ni el tour ni DEFAULT_TTS_VOICE dicen otra (B14 elige la definitiva). */
export const FALLBACK_TTS_VOICE = 'Adrian';

type LaneSeg = Segment<TargetLang> & { speed: number };

export interface LiveKitIoOptions {
  req: StartSessionRequest;
  log: Logger;
  metrics: Metrics;
  engines: Engines;
  uplinkMs: number;
  defaultVoice?: string | undefined;
  now?: () => number;
}

interface LangPipe {
  lang: TargetLang;
  stream: SttTranslateStream | null;
  streamStartWallMs: number | null;
  segmenter: Segmenter;
  publisher: LangPublisher;
  /** null si la sesión es solo subtítulos (`captionsOnly`). */
  lane: TtsLane<LaneSeg> | null;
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
  private esSegmenter: Segmenter | null = null;
  private readonly pipes = new Map<TargetLang, LangPipe>();
  private statusTimer: NodeJS.Timeout | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private lastStatus: Promise<unknown> = Promise.resolve();
  private sessionPaused = false;
  private micActive = false;
  private speakingMs = 0;
  private lazy: LazyTts | null = null;
  private connected = false;
  private prewarmPending = false;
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
      const pipe: LangPipe = {
        lang,
        stream: null,
        streamStartWallMs: null,
        segmenter: createSegmenter({
          lang,
          now: this.now,
          uplinkMs: this.opts.uplinkMs,
          streamStartWallMs: () => pipe.streamStartWallMs,
          onPartial: (p) => void this.publishPartial(p),
          onSegment: (s) => this.onTargetSegment(pipe, s),
        }),
        publisher,
        lane: null,
        lags: [],
        lastLagMs: 0,
        lagMaxMs: 0,
        segments: 0,
        ttsMs: 0,
      };
      this.pipes.set(lang, pipe);
    }
    // Voz por idioma según el TTS perezoso (B06): en demo, todos desde el principio.
    this.lazy = new LazyTts({
      langs: req.targetLangs,
      lazy: req.limits.lazyTts,
      captionsOnly: req.limits.captionsOnly,
      now: this.now,
    });
    this.applyLazy(this.lazy.start());
    // Subtítulos en español: mismas reglas, texto del original, sin TTS.
    this.esSegmenter = createSegmenter({
      lang: 'es',
      textFrom: 'original',
      now: this.now,
      uplinkMs: this.opts.uplinkMs,
      streamStartWallMs: () => this.esStreamStartWallMs,
      onPartial: (p) => void this.publishPartial(p),
      onSegment: (s) => void this.publishCaption(this.caption(s, 'final')),
    });

    // Flujos de STT: `es` + uno por destino.
    const base = { sampleRate: 16000 as const, glossary: req.glossary, context: req.tourContext };
    const es = await this.opts.engines.stt.open({ ...base, targetLang: null });
    es.on('tokens', (t) => this.esSegmenter?.push(t));
    es.on('error', (e) => this.onEngineError('es', e.engine, e.code, e.message));
    this.esStream = es;
    for (const pipe of this.pipes.values()) {
      const stream = await this.opts.engines.stt.open({ ...base, targetLang: pipe.lang });
      stream.on('tokens', (t) => pipe.segmenter.push(t));
      stream.on('error', (e) => this.onEngineError(pipe.lang, e.engine, e.code, e.message));
      pipe.stream = stream;
    }

    this.data = new RoomData(room, this.log);
    this.data.listen({
      onControl: (cmd) => {
        this.log.info({ action: cmd.action }, 'control del guía');
        if (cmd.action === 'flush') this.flushSegments();
        else ctx.control(cmd.action);
      },
      onFlag: () => ctx.flag(),
    });
    this.listeners = new ListenerCounter(room, (counts) => {
      if (this.lazy) this.applyLazy(this.lazy.update(counts));
      this.publishStatusNow();
    });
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
    this.tickTimer = setInterval(() => this.tickSegmenters(), SEGMENTER_TICK_MS);
    this.statusTimer = setInterval(() => this.publishStatusNow(), STATUS_INTERVAL_MS);
    this.connected = true;
    if (this.prewarmPending) void this.prewarm();
  }

  /**
   * BRIEFING §10.1: los flujos de STT ya están abiertos desde `connect`; aquí se abren las conexiones TTS de todos
   * los idiomas configurados (también los perezosos) y se sintetiza una frase que se descarta. Si llega antes de
   * unirse a la sala, se hace justo después.
   */
  async prewarm(): Promise<void> {
    if (!this.connected) {
      this.prewarmPending = true;
      return;
    }
    this.prewarmPending = false;
    if (!this.ttsEnabled) return;
    const results = await prewarmTts(this.opts.engines.tts, this.opts.req.targetLangs, (l) => this.voiceOf(l));
    this.log.info({ results }, 'precalentado');
  }

  private voiceOf(lang: TargetLang): string {
    return this.opts.req.voices[lang] ?? this.opts.defaultVoice ?? FALLBACK_TTS_VOICE;
  }

  /** Abre o cierra la voz de los idiomas que cambian (TTS perezoso). */
  private applyLazy(changes: LazyTtsChange[]): void {
    for (const c of changes) {
      const pipe = this.pipes.get(c.lang);
      if (!pipe) continue;
      if (c.active && !pipe.lane) this.openLane(pipe);
      if (!c.active && pipe.lane) this.closeLane(pipe);
      this.log.info({ lang: c.lang, active: c.active, reason: c.reason }, 'voz del idioma');
    }
    if (changes.length > 0) this.publishStatusNow();
  }

  private openLane(pipe: LangPipe): void {
    const { lang } = pipe;
    pipe.lane = new TtsLane<LaneSeg>({
      lang,
      tts: this.opts.engines.tts,
      sink: pipe.publisher,
      voice: this.voiceOf(lang),
      now: this.now,
      onTtfb: (ms) => this.opts.metrics.ttsTtfbMs.observe({ lang, provider: this.opts.engines.tts.name }, ms),
      onResult: (r) => this.onLaneResult(pipe, r),
      onModeChange: (mode) => {
        this.log.warn({ lang, mode }, 'modo de voz del idioma');
        this.publishStatusNow();
      },
    });
  }

  /** Lo que estuviera pendiente sale como subtítulo (cancelled) y la pista se queda en silencio. */
  private closeLane(pipe: LangPipe): void {
    const lane = pipe.lane;
    pipe.lane = null;
    lane?.close();
    pipe.publisher.clear();
  }

  pause(): void {
    this.sessionPaused = true;
    this.syncStreams();
    // Regla 6 del segmentador: la pausa corta lo pendiente.
    this.flushSegments();
  }

  resume(): void {
    this.sessionPaused = false;
    this.syncStreams();
  }

  stateChanged(_state: SessionState): void {
    this.publishStatusNow();
  }

  async drain(signal: AbortSignal): Promise<void> {
    // Fin de sesión (regla 6): se corta lo pendiente y se espera a que suene lo encolado.
    this.flushSegments();
    await Promise.all(
      [...this.pipes.values()].map(async (p) => {
        await p.lane?.idle(signal);
        await p.publisher.drained(signal);
      }),
    );
  }

  async disconnect(): Promise<void> {
    for (const t of [this.statusTimer, this.tickTimer]) if (t) clearInterval(t);
    this.statusTimer = null;
    this.tickTimer = null;
    this.publishStatusNow();
    await this.lastStatus.catch(() => undefined);
    await this.guide?.close();
    for (const p of this.pipes.values()) {
      p.lane?.close();
      await p.stream?.close().catch(() => undefined);
      await p.publisher.close(this.room);
    }
    await this.esStream?.close().catch(() => undefined);
    this.listeners?.close();
    this.data?.close();
    (this.opts.engines.tts as { close?: () => void }).close?.();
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
      const queueMs = p.lane ? p.lane.queuedMs() : p.publisher.queuedMs();
      const degraded = p.lane?.degraded === true;
      const voiced = p.lane !== null;
      langs[p.lang] = {
        listeners: this.listeners?.get(p.lang) ?? 0,
        ttsActive: voiced && !degraded,
        mode: !this.ttsEnabled ? 'captions_only' : !voiced ? 'off' : degraded ? 'degraded' : 'normal',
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
      ...([...this.pipes.values()].some((p) => p.lane?.degraded) ? { alert: 'engine_error' as const } : {}),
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

  private tickSegmenters(): void {
    this.esSegmenter?.tick();
    for (const p of this.pipes.values()) p.segmenter.tick();
    if (this.lazy) this.applyLazy(this.lazy.tick());
  }

  private flushSegments(): void {
    this.esSegmenter?.flush('flush');
    for (const p of this.pipes.values()) p.segmenter.flush('flush');
  }

  // ---------------------------------------------------------------- subtítulos

  private caption(
    s: Pick<Segment, 'lang' | 'seq' | 'text'> & { srcStartWallMs: number | null; srcEndWallMs: number | null },
    kind: CaptionEvent['kind'],
    audio?: CaptionEvent['audio'],
  ): CaptionEvent {
    return {
      v: 1,
      type: 'caption',
      sessionId: this.opts.req.sessionId,
      lang: s.lang,
      seq: s.seq,
      kind,
      text: s.text.slice(0, LIMITS.captionMaxChars),
      ...(s.srcStartWallMs !== null ? { srcStartMs: s.srcStartWallMs } : {}),
      ...(s.srcEndWallMs !== null ? { srcEndMs: s.srcEndWallMs } : {}),
      emittedAtMs: this.now(),
      ...(audio ? { audio } : {}),
    };
  }

  private async publishPartial(p: PartialCaption<Lang>): Promise<void> {
    await this.publishCaption(this.caption(p, 'partial'));
  }

  private onTargetSegment(pipe: LangPipe, s: Segment<TargetLang>): void {
    pipe.segments += 1;
    this.opts.metrics.segmentsTotal.inc({ lang: pipe.lang, flush_reason: s.flushReason });
    if (!pipe.lane) {
      void this.publishCaption(this.caption(s, 'final'));
      return;
    }
    pipe.lane.push({ ...s, speed: 1 });
  }

  // ---------------------------------------------------------------- voz

  /** Resultado del carril de TTS: el subtítulo final sale con `audio` si sonó, o solo con el texto si no. */
  private onLaneResult(pipe: LangPipe, r: LaneResult<LaneSeg>): void {
    const seg = r.segment;
    if (!r.ok) {
      if (r.reason === 'tts_failed') {
        this.onEngineError(pipe.lang, this.opts.engines.tts.name, 'tts_failed', r.error ?? '');
      }
      void this.publishCaption(this.caption(seg, 'final'));
      return;
    }
    pipe.ttsMs += r.durationMs;
    // lag = playStartWall − srcEndWall (BRIEFING §8.5)
    const lag = Math.max(0, r.plannedStartMs - seg.srcEndWallMs);
    pipe.lastLagMs = lag;
    pipe.lagMaxMs = Math.max(pipe.lagMaxMs, lag);
    pipe.lags.push({ atMs: this.now(), lagMs: lag });
    this.opts.metrics.lagMs.observe({ lang: pipe.lang }, lag);
    void this.publishCaption(
      this.caption(seg, 'final', {
        plannedStartMs: r.plannedStartMs,
        durationMs: r.durationMs,
        speed: seg.speed,
        skipped: false,
      }),
    );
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
