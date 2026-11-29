// E/S real de una sesión: sala LiveKit + flujos de STT (1 `es` + N destinos) + segmentador (packages/pipeline)
// + controlador de retraso y condensación (packages/pipeline, B07) + carril de TTS por idioma (src/audio/tts-lane.ts)
// + pistas tr-{lang}. El `status` sale por StatusPublisher (1 Hz y al cambiar state/alert).
import type { Room } from '@livekit/rtc-node';
import {
  type CaptionEvent,
  type Lang,
  LIMITS,
  type StartSessionRequest,
  type StatusEvent,
  type TargetLang,
} from '@radioguia/contracts';
import {
  condense,
  createSegmenter,
  LagController,
  type PartialCaption,
  RollingWindow,
  type Segment,
  type Segmenter,
  SeqRing,
  TRIM_KEEP_MS,
} from '@radioguia/pipeline';
import { type LaneResult, TtsLane } from '../audio/tts-lane';
import type { Engines } from '../engines';
import type { SttTranslateStream } from '../engines/types';
import { GuideAudioInput } from '../livekit/audio-in';
import { RoomData } from '../livekit/data';
import { ListenerCounter } from '../livekit/listeners';
import { LangPublisher } from '../livekit/publishers';
import { joinRoom, leaveRoom } from '../livekit/room';
import { registerRpc } from '../livekit/rpc';
import type { Logger } from '../log';
import type { Metrics } from '../metrics/registry';
import { SessionControl } from './control';
import { SessionCost } from './cost-meter';
import { LazyTts, type LazyTtsChange } from './lazy-tts';
import { prewarmTts } from './prewarm';
import { StatusPublisher } from './status-publisher';
import type { IoSnapshot, IoSummary, SessionIo, SessionIoContext, SessionState } from './TourSession';

export const STATUS_INTERVAL_MS = 1000;
/** Temporizador del segmentador (regla de silencio y parciales pendientes), BRIEFING §8.4. */
export const SEGMENTER_TICK_MS = 100;
/** Voz si ni el tour ni DEFAULT_TTS_VOICE dicen otra (B14 elige la definitiva). */
export const FALLBACK_TTS_VOICE = 'Adrian';

/** Lo que va al carril: el texto que se dice (quizá condensado) y el del subtítulo (el original). */
type LaneSeg = Segment<TargetLang> & { speed: number; trimKeepMs: number | null; captionText: string };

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
  lag: LagController;
  /** Retraso de cada segmento que sonó (ventana de 60 s para status; totales para el resumen). */
  lags: RollingWindow;
  lastLagMs: number;
  segments: number;
  skipped: number;
  ttsMs: number;
  /** Términos que la condensación no puede tocar: el glosario en español y su traducción a este idioma. */
  protectedTerms: string[];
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
  private status: StatusPublisher | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private sessionPaused = false;
  private micActive = false;
  private speakingMs = 0;
  private readonly cost: SessionCost;
  private control: SessionControl | null = null;
  /** Últimos 50 finales por idioma (es + destinos) para el RPC de backfill. */
  private readonly rings = new Map<Lang, SeqRing<CaptionEvent>>();
  private unregisterRpc: (() => void) | null = null;
  private lazy: LazyTts | null = null;
  private connected = false;
  private prewarmPending = false;
  private readonly now: () => number;
  private readonly log: Logger;

  constructor(private readonly opts: LiveKitIoOptions) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log.child({ sessionId: opts.req.sessionId });
    this.cost = new SessionCost(opts.metrics, { now: this.now, ttsProvider: opts.engines.tts.name });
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
        lag: new LagController({ now: this.now }),
        lags: new RollingWindow({ now: this.now }),
        lastLagMs: 0,
        segments: 0,
        skipped: 0,
        ttsMs: 0,
        protectedTerms: req.glossary.flatMap((g) => [g.term, g.translations[lang] ?? ''].filter(Boolean)),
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
    this.cost.meter.openStream('es');
    es.on('tokens', (t) => this.esSegmenter?.push(t));
    es.on('error', (e) => this.onEngineError('es', e.engine, e.code, e.message));
    this.esStream = es;
    for (const pipe of this.pipes.values()) {
      const stream = await this.opts.engines.stt.open({ ...base, targetLang: pipe.lang });
      this.cost.meter.openStream(pipe.lang);
      stream.on('tokens', (t) => pipe.segmenter.push(t));
      stream.on('error', (e) => this.onEngineError(pipe.lang, e.engine, e.code, e.message));
      pipe.stream = stream;
    }

    this.control = new SessionControl(
      {
        // pause/resume pasan por la sesión (estado paused ⇄ live), que llama a this.pause()/this.resume().
        pause: () => ctx.control('pause'),
        resume: () => ctx.control('resume'),
        flush: () => this.flushSegments(),
      },
      req.targetLangs,
      this.now,
    );
    for (const lang of ['es' as const, ...req.targetLangs])
      this.rings.set(lang, new SeqRing<CaptionEvent>(LIMITS.backfillMaxSegments));
    this.unregisterRpc = registerRpc(room, {
      backfill: (r) => this.rings.get(r.lang)?.since(r.sinceSeq) ?? [],
      now: this.now,
    });
    this.data = new RoomData(room, this.log);
    this.data.listen({
      onControl: (cmd) => {
        this.log.info({ action: cmd.action }, 'control del guía');
        this.control?.handle(cmd);
      },
      onFlag: (flag, from) => {
        if (this.control?.flag(flag, from.identity)) {
          ctx.flag();
          this.publishStatusNow();
        }
      },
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
    const data = this.data;
    this.status = new StatusPublisher({
      now: this.now,
      intervalMs: STATUS_INTERVAL_MS,
      getStatus: () => this.statusWithMetrics(),
      publish: (st) => data.publishStatus(st),
    });
    this.status.start();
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
    for (const r of results) this.cost.meter.addTts(r.lang, r.audioMs / 1000, r.ok ? 3 : 0, 'prewarm');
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
      onTtfb: (ms) => {
        pipe.lag.observeTtfb(ms);
        this.opts.metrics.ttsTtfbMs.observe({ lang, provider: this.opts.engines.tts.name }, ms);
      },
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
    // Deja de enviar audio a Soniox (pause() de cada flujo; el keepalive mantiene la conexión).
    this.syncStreams();
    // Regla 6 del segmentador: la pausa corta lo pendiente (sus subtítulos salen)...
    this.flushSegments();
    // ...y se vacía el TTS: lo que estuviera sonando o en cola se corta (sale solo como subtítulo).
    for (const p of this.pipes.values()) {
      p.lane?.cancelAll();
      p.publisher.clear();
    }
  }

  resume(): void {
    this.sessionPaused = false;
    this.syncStreams();
  }

  stateChanged(state: SessionState): void {
    this.cost.setSessionLive(state === 'live');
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
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
    this.status?.stop();
    this.status?.publishNow();
    await this.status?.flush();
    await this.guide?.close();
    for (const p of this.pipes.values()) {
      p.lane?.close();
      await p.stream?.close().catch(() => undefined);
      this.cost.meter.closeStream(p.lang);
      await p.publisher.close(this.room);
    }
    await this.esStream?.close().catch(() => undefined);
    this.cost.meter.closeStream('es');
    this.cost.sync();
    this.listeners?.close();
    this.unregisterRpc?.();
    this.data?.close();
    (this.opts.engines.tts as { close?: () => void }).close?.();
    if (this.room) await leaveRoom(this.room);
    this.room = null;
    this.log.info({ framesIn: this.guide?.framesIn ?? 0, published: this.data?.published }, 'fuera de la sala');
  }

  snapshot(): IoSnapshot {
    const langs: StatusEvent['langs'] = {};
    let anyDegraded = false;
    let anyLagHigh = false;
    for (const p of this.pipes.values()) {
      const queueMs = p.lane ? p.lane.queuedMs() : p.publisher.queuedMs();
      const degraded = p.lane?.degraded === true;
      const voiced = p.lane !== null;
      anyDegraded ||= degraded;
      // Aviso al guía (§8.5): algún idioma con voz en N3 durante > 3 s.
      if (voiced && !degraded && p.lag.alert()) anyLagHigh = true;
      let mode: NonNullable<StatusEvent['langs'][TargetLang]>['mode'] = 'normal';
      if (!this.ttsEnabled) mode = 'captions_only';
      else if (!voiced) mode = 'off';
      else if (degraded) mode = 'degraded';
      else if (p.lag.currentLevel >= 2) mode = 'catchup';
      langs[p.lang] = {
        listeners: this.listeners?.get(p.lang) ?? 0,
        ttsActive: voiced && !degraded,
        mode,
        lagMs: Math.round(p.lastLagMs),
        lagP50Ms: Math.round(p.lags.percentile(50)),
        lagP95Ms: Math.round(p.lags.percentile(95)),
        queueMs,
        speed: voiced ? p.lag.lastSpeed : 1,
        speaking: queueMs > 0,
      };
    }
    let alert: StatusEvent['alert'] = 'none';
    if (anyDegraded) alert = 'engine_error';
    else if (anyLagHigh) alert = 'lag_high';
    return {
      guide: this.guide?.state() ?? { connected: false, micPublished: false, speaking: false },
      sourceListeners: this.listeners?.get('es') ?? 0,
      langs,
      speakingSec: Math.round(this.speakingMs / 1000),
      costUsd: this.cost.meter.snapshot().liveUsd,
      ...(alert !== 'none' ? { alert } : {}),
    };
  }

  summary(): IoSummary {
    const langs: IoSummary['langs'] = {};
    for (const p of this.pipes.values()) {
      const total = p.lags.total();
      langs[p.lang] = {
        listenersPeak: this.listeners?.peakOf(p.lang) ?? 0,
        lagP50Ms: Math.round(total.p50),
        lagP95Ms: Math.round(total.p95),
        lagMaxMs: Math.round(total.max),
        segments: p.segments,
        droppedSegments: p.skipped,
        ttsSeconds: Math.round(p.ttsMs / 100) / 10,
        flags: this.control?.flagsByLang[p.lang] ?? 0,
      };
    }
    return {
      speakingSec: Math.round(this.speakingMs / 1000),
      costUsd: this.cost.sync().totalUsd,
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
    this.cost.setMicLive(active);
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
    // Control de retraso (§8.5), al encolar.
    const d = pipe.lag.decide(s.srcEndWallMs, pipe.lane.queuedMs());
    this.opts.metrics.lagLevel.set({ lang: pipe.lang }, d.level);
    if (d.resync) {
      const dropped = pipe.lane.resync();
      this.log.warn({ lang: pipe.lang, predictedMs: d.predictedMs, dropped }, 'resincronización (N4)');
    }
    let spoken = s.text;
    if (d.condense) {
      const c = condense(s.text, pipe.lang, pipe.protectedTerms);
      if (c.savedChars > 0) {
        spoken = c.text;
        this.opts.metrics.condenseSavedCharsTotal.inc({ lang: pipe.lang }, c.savedChars);
      }
    }
    pipe.lane.push({ ...s, text: spoken, captionText: s.text, speed: d.speed, trimKeepMs: TRIM_KEEP_MS[d.silence] });
  }

  // ---------------------------------------------------------------- voz

  /** Resultado del carril de TTS: el subtítulo final sale con `audio` si sonó, o solo con el texto si no. */
  private onLaneResult(pipe: LangPipe, r: LaneResult<LaneSeg>): void {
    // El subtítulo lleva el texto original, aunque la voz diga la versión condensada.
    const seg = { ...r.segment, text: r.segment.captionText };
    if (!r.ok) {
      if (r.reason === 'tts_failed') {
        this.onEngineError(pipe.lang, this.opts.engines.tts.name, 'tts_failed', r.error ?? '');
      }
      if (r.reason === 'skipped') {
        // Resincronización: subtítulo sí, voz no (`caption.audio.skipped = true`).
        pipe.skipped += 1;
        this.opts.metrics.segmentsSkippedTotal.inc({ lang: pipe.lang, flush_reason: r.segment.flushReason });
        void this.publishCaption(
          this.caption(seg, 'final', { plannedStartMs: this.now(), durationMs: 0, speed: seg.speed, skipped: true }),
        );
        return;
      }
      void this.publishCaption(this.caption(seg, 'final'));
      return;
    }
    pipe.ttsMs += r.durationMs;
    this.cost.meter.addTts(pipe.lang, r.durationMs / 1000, r.segment.text.length);
    // lag = playStartWall − srcEndWall (BRIEFING §8.5)
    const lag = Math.max(0, r.plannedStartMs - seg.srcEndWallMs);
    pipe.lastLagMs = lag;
    pipe.lags.add(lag);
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
    if (c.kind === 'final') this.rings.get(c.lang)?.push(c);
    await this.data?.publishCaption(c);
  }

  private publishStatusNow(): void {
    this.status?.publishNow();
  }

  /** `status` de la sesión; de paso actualiza los gauges de Prometheus. */
  private statusWithMetrics(): StatusEvent {
    if (!this.ctx) throw new Error('sin contexto de sesión');
    this.cost.sync();
    const status = this.ctx.status();
    for (const [lang, l] of Object.entries(status.langs)) {
      if (!l) continue;
      this.opts.metrics.queueMs.set({ lang }, l.queueMs);
      this.opts.metrics.listeners.set({ lang }, l.listeners);
      this.opts.metrics.speed.set({ lang }, l.speed);
    }
    this.opts.metrics.listeners.set({ lang: 'es' }, status.sourceListeners);
    return status;
  }

  private onEngineError(stream: string, engine: string, code: string, message: string): void {
    this.opts.metrics.engineErrorsTotal.inc({ engine, code });
    this.log.warn({ stream, engine, code, message }, 'error de motor');
  }
}
