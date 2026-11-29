// Una sesión de traducción (un tour en directo). Esqueleto con la máquina de estados
//   starting → live ⇄ paused → ending → ended | error
// La E/S real (LiveKit, motores) entra por `SessionIo` en B02; aquí solo ciclo de vida, límites y resumen.
import {
  type StartSessionRequest,
  type StatusEvent,
  type TargetLang,
  type WorkerSummary,
  WorkerSummarySchema,
} from '@radioguia/contracts';
import type { CallbackClient } from '../http/callback';
import type { Logger } from '../log';

export type SessionState = StatusEvent['state'];
/** `guide_timeout` es interno (10 min sin guía ni oyentes, B11); la API HTTP solo acepta los tres primeros. */
export type StopReason = 'guide_ended' | 'admin' | 'timeout' | 'guide_timeout';
export type EndedReason = WorkerSummary['endedReason'];

const TRANSITIONS: Record<SessionState, readonly SessionState[]> = {
  starting: ['live', 'ending', 'error'],
  live: ['paused', 'ending', 'error'],
  paused: ['live', 'ending', 'error'],
  ending: ['ended', 'error'],
  ended: [],
  error: [],
};

export function canTransition(from: SessionState, to: SessionState): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTerminal(state: SessionState): boolean {
  return state === 'ended' || state === 'error';
}

/** Lo que la E/S puede pedir a la sesión. */
export interface SessionIoContext {
  /** `StatusEvent` actual (incluye lo que aporta `SessionIo.snapshot`). */
  status(): StatusEvent;
  /** Orden del guía por `rg.control.v1` (`flush` lo resuelve la propia E/S). */
  control(action: 'pause' | 'resume'): void;
  /** Un oyente marcó un subtítulo (`rg.flag.v1`). */
  flag(): void;
  /** La E/S pide terminar la sesión (p. ej. `guide_timeout`). */
  end(reason: StopReason): void;
}

/** Datos en vivo que la E/S añade al `status` y al resumen. */
export interface IoSnapshot {
  guide: StatusEvent['guide'];
  sourceListeners: number;
  langs: StatusEvent['langs'];
  speakingSec: number;
  /** Solo directo (lo que ve el proyector). */
  costUsd?: number;
  alert?: StatusEvent['alert'];
}

export interface IoSummary {
  speakingSec: number;
  /** Directo + precalentado. */
  costUsd?: number;
  sourceListenersPeak: number;
  langs: WorkerSummary['langs'];
}

/** E/S de la sesión (LiveKit + motores, src/session/LiveKitIo.ts). Por defecto no hace nada. */
export interface SessionIo {
  connect(ctx: SessionIoContext): Promise<void>;
  prewarm(): Promise<void>;
  pause(): void;
  resume(): void;
  /** Vacía las colas de audio pendientes; debe respetar `signal` (se aborta a los `drainTimeoutMs`). */
  drain(signal: AbortSignal): Promise<void>;
  /** Se llama después de pasar a `ended` o `error`: publica el último status y sale de la sala. */
  disconnect(): Promise<void>;
  snapshot?(): IoSnapshot;
  summary?(): IoSummary;
  stateChanged?(state: SessionState): void;
}

export const NOOP_IO: SessionIo = {
  connect: async () => undefined,
  prewarm: async () => undefined,
  pause: () => undefined,
  resume: () => undefined,
  drain: async () => undefined,
  disconnect: async () => undefined,
};

export interface TourSessionDeps {
  req: StartSessionRequest;
  log: Logger;
  callback: CallbackClient;
  io?: SessionIo;
  now?: () => number;
  /** Plazo máximo para vaciar colas al parar (plan B01: ≤ 4 s). */
  drainTimeoutMs?: number;
  onStateChange?: (session: TourSession, from: SessionState, to: SessionState) => void;
}

export const DRAIN_TIMEOUT_MS = 4000;

export class TourSession {
  readonly id: string;
  readonly req: StartSessionRequest;
  private _state: SessionState = 'starting';
  private endedReason: EndedReason | undefined;
  private readonly io: SessionIo;
  private readonly log: Logger;
  private readonly now: () => number;
  private readonly startedAtMs: number;
  private endedAtMs: number | null = null;
  private maxDurationTimer: NodeJS.Timeout | null = null;
  private stopping: Promise<void> | null = null;
  private flags = 0;

  constructor(private readonly deps: TourSessionDeps) {
    this.req = deps.req;
    this.id = deps.req.sessionId;
    this.io = deps.io ?? NOOP_IO;
    this.now = deps.now ?? Date.now;
    this.log = deps.log.child({ sessionId: this.id });
    this.startedAtMs = this.now();
  }

  get state(): SessionState {
    return this._state;
  }

  private transition(to: SessionState): boolean {
    const from = this._state;
    if (from === to) return true;
    if (!canTransition(from, to)) {
      this.log.warn({ from, to }, 'transición de estado no permitida');
      return false;
    }
    this._state = to;
    this.log.info({ from, to }, 'estado de la sesión');
    this.deps.onStateChange?.(this, from, to);
    try {
      this.io.stateChanged?.(to);
    } catch (err) {
      this.log.warn({ err }, 'stateChanged de la E/S falló');
    }
    return true;
  }

  async start(): Promise<void> {
    if (this._state !== 'starting') return;
    const maxMs = this.req.limits.maxDurationMin * 60_000;
    if (maxMs > 0) {
      this.maxDurationTimer = setTimeout(() => void this.stop('timeout'), maxMs);
      this.maxDurationTimer.unref();
    }
    try {
      await this.io.connect({
        status: () => this.stats(),
        control: (action) => {
          if (action === 'pause') this.pause();
          else this.resume();
        },
        flag: () => {
          this.flags += 1;
        },
        end: (reason) => {
          void this.stop(reason);
        },
      });
    } catch (err) {
      this.log.error({ err }, 'no se pudo arrancar la sesión');
      await this.fail();
      return;
    }
    // Si llegó un stop mientras conectaba, stop() se encarga de desconectar.
    if (this._state === 'starting') this.transition('live');
  }

  async prewarm(): Promise<void> {
    if (isTerminal(this._state) || this._state === 'ending') return;
    await this.io.prewarm();
  }

  pause(): boolean {
    if (this._state !== 'live') return false;
    this.io.pause();
    return this.transition('paused');
  }

  resume(): boolean {
    if (this._state !== 'paused') return false;
    this.io.resume();
    return this.transition('live');
  }

  /** Idempotente: llamadas repetidas devuelven la misma promesa. */
  stop(reason: StopReason): Promise<void> {
    if (this.stopping) return this.stopping;
    if (isTerminal(this._state)) return Promise.resolve();
    this.stopping = this.doStop(reason);
    return this.stopping;
  }

  private async doStop(reason: StopReason): Promise<void> {
    this.endedReason = reason;
    this.transition('ending');
    this.clearTimers();
    const drainMs = this.deps.drainTimeoutMs ?? DRAIN_TIMEOUT_MS;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), drainMs);
    try {
      await Promise.race([
        this.io.drain(ctrl.signal),
        new Promise<void>((resolve) => ctrl.signal.addEventListener('abort', () => resolve(), { once: true })),
      ]);
      if (ctrl.signal.aborted) this.log.warn({ drainMs }, 'colas sin vaciar al agotar el plazo');
    } catch (err) {
      this.log.warn({ err }, 'error al vaciar colas');
    } finally {
      clearTimeout(timer);
    }
    this.endedAtMs = this.now();
    this.transition('ended');
    await this.safeDisconnect();
    await this.sendSummary();
  }

  private async fail(): Promise<void> {
    this.endedReason = 'error';
    this.clearTimers();
    this.endedAtMs = this.now();
    this.transition('error');
    await this.safeDisconnect();
    await this.sendSummary();
  }

  private clearTimers(): void {
    if (this.maxDurationTimer) clearTimeout(this.maxDurationTimer);
    this.maxDurationTimer = null;
  }

  private async safeDisconnect(): Promise<void> {
    try {
      await this.io.disconnect();
    } catch (err) {
      this.log.warn({ err }, 'error al desconectar');
    }
  }

  private elapsedSec(): number {
    return Math.max(0, Math.round(((this.endedAtMs ?? this.now()) - this.startedAtMs) / 1000));
  }

  private ioSnapshot(): IoSnapshot | null {
    try {
      return this.io.snapshot?.() ?? null;
    } catch (err) {
      this.log.warn({ err }, 'snapshot de la E/S falló');
      return null;
    }
  }

  /** `StatusEvent` actual: estado y tiempos de la sesión + datos en vivo de la E/S. */
  stats(): StatusEvent {
    const snap = this.ioSnapshot();
    const langs: StatusEvent['langs'] = {};
    for (const lang of this.req.targetLangs) {
      const captionsOnly = this.req.limits.captionsOnly;
      langs[lang] = {
        listeners: 0,
        ttsActive: !captionsOnly && !this.req.limits.lazyTts,
        mode: captionsOnly ? 'captions_only' : 'normal',
        lagMs: 0,
        lagP50Ms: 0,
        lagP95Ms: 0,
        queueMs: 0,
        speed: 1,
        speaking: false,
      };
    }
    return {
      v: 1,
      type: 'status',
      sessionId: this.id,
      atMs: this.now(),
      state: this._state,
      ...(this.endedReason ? { endedReason: this.endedReason } : {}),
      guide: snap?.guide ?? { connected: false, micPublished: false, speaking: false },
      sourceListeners: snap?.sourceListeners ?? 0,
      langs: { ...langs, ...snap?.langs },
      alert: this._state === 'error' ? 'engine_error' : (snap?.alert ?? 'none'),
      elapsedSec: this.elapsedSec(),
      speakingSec: snap?.speakingSec ?? 0,
      costUsd: Math.round((snap?.costUsd ?? 0) * 10_000) / 10_000,
      flagsTotal: this.flags,
    };
  }

  summary(): WorkerSummary {
    let io: IoSummary | null = null;
    try {
      io = this.io.summary?.() ?? null;
    } catch (err) {
      this.log.warn({ err }, 'summary de la E/S falló');
    }
    const langs: WorkerSummary['langs'] = {};
    for (const lang of this.req.targetLangs as TargetLang[]) {
      langs[lang] = {
        listenersPeak: 0,
        lagP50Ms: 0,
        lagP95Ms: 0,
        lagMaxMs: 0,
        segments: 0,
        droppedSegments: 0,
        ttsSeconds: 0,
        flags: 0,
      };
    }
    return {
      sessionId: this.id,
      endedReason: this.endedReason ?? 'error',
      durationSec: this.elapsedSec(),
      speakingSec: io?.speakingSec ?? 0,
      costUsd: Math.round((io?.costUsd ?? 0) * 10_000) / 10_000,
      sourceListenersPeak: io?.sourceListenersPeak ?? 0,
      langs: { ...langs, ...io?.langs },
    };
  }

  private async sendSummary(): Promise<void> {
    const summary = WorkerSummarySchema.parse(this.summary());
    await this.deps.callback.summary(summary).catch(() => false);
  }
}
