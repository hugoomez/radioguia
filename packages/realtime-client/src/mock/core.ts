// Piezas compartidas por los tres drivers simulados: store observable, reproductor de la línea de tiempo
// y libro de subtítulos por idioma.
import type { CaptionEvent, Lang, RealtimeMessage, SessionSummary, StatusEvent, Timeline } from '@radioguia/contracts';
import type { CaptionLine } from '../api';

export const HISTORY_MAX = 50;

/** Store mínimo compatible con useState/useSyncExternalStore. */
export class Store<T extends object> {
  private listeners = new Set<(s: T) => void>();
  constructor(private state: T) {}
  get(): T {
    return this.state;
  }
  set(patch: Partial<T>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }
  subscribe(fn: (s: T) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export interface Clock {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (id: unknown) => void;
}
export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

export interface PlayerOptions {
  sessionId: string;
  /** 2 = el doble de rápido (?speed=2). */
  speed?: number;
  /** En bucle se omiten los estados ending/ended para que la demo no se cierre sola. */
  loop?: boolean;
  /** Empieza en este instante de la línea de tiempo (ms). */
  fromMs?: number;
  clock?: Clock;
  onMessage: (msg: RealtimeMessage) => void;
  onEnd?: () => void;
}

/**
 * Reproduce una línea de tiempo reescribiendo sessionId y tiempos al reloj actual
 * (tiempo_real = inicio + atMs / speed).
 */
export class TimelinePlayer {
  private timer: unknown = null;
  private index = 0;
  private baseWall = 0;
  private positionMs = 0;
  private playing = false;
  private readonly speed: number;
  private readonly clock: Clock;
  private readonly entries: Timeline['entries'];

  constructor(
    readonly timeline: Timeline,
    private readonly opts: PlayerOptions,
  ) {
    this.speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
    this.clock = opts.clock ?? realClock;
    this.entries = opts.loop
      ? timeline.entries.filter((e) => !(e.message.type === 'status' && ['ending', 'ended'].includes(e.message.state)))
      : timeline.entries;
    this.positionMs = opts.fromMs ?? 0;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    this.baseWall = this.clock.now() - this.positionMs / this.speed;
    this.index = this.entries.findIndex((e) => e.atMs >= this.positionMs);
    if (this.index < 0) this.index = this.entries.length;
    this.scheduleNext();
  }

  pause(): void {
    if (!this.playing) return;
    this.positionMs = (this.clock.now() - this.baseWall) * this.speed;
    this.playing = false;
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = null;
  }

  stop(): void {
    this.pause();
    this.positionMs = 0;
    this.index = 0;
  }

  /** Emite de golpe todos los mensajes hasta `atMs` (para congelar escenarios con datos verosímiles). */
  seek(atMs: number): void {
    this.baseWall = this.clock.now() - atMs / this.speed;
    for (const e of this.entries) if (e.atMs <= atMs) this.opts.onMessage(this.rewrite(e.message));
    this.positionMs = atMs;
  }

  private scheduleNext(): void {
    if (!this.playing) return;
    if (this.index >= this.entries.length) {
      this.opts.onEnd?.();
      if (this.opts.loop && this.playing) {
        // Nueva vuelta: mismo ritmo, tiempos a partir de ahora.
        this.index = 0;
        this.positionMs = 0;
        this.baseWall = this.clock.now();
      } else {
        this.playing = false;
        return;
      }
    }
    const entry = this.entries[this.index];
    if (!entry) return;
    const due = this.baseWall + entry.atMs / this.speed;
    this.timer = this.clock.setTimeout(
      () => {
        this.timer = null;
        this.index += 1;
        this.opts.onMessage(this.rewrite(entry.message));
        this.scheduleNext();
      },
      Math.max(0, due - this.clock.now()),
    );
  }

  private rewrite(msg: RealtimeMessage): RealtimeMessage {
    const t = (ms: number) => Math.round(this.baseWall + ms / this.speed);
    switch (msg.type) {
      case 'caption':
        return {
          ...msg,
          sessionId: this.opts.sessionId,
          emittedAtMs: t(msg.emittedAtMs),
          ...(msg.srcStartMs !== undefined && { srcStartMs: t(msg.srcStartMs) }),
          ...(msg.srcEndMs !== undefined && { srcEndMs: t(msg.srcEndMs) }),
          ...(msg.audio && { audio: { ...msg.audio, plannedStartMs: t(msg.audio.plannedStartMs) } }),
        };
      case 'status':
        return { ...msg, sessionId: this.opts.sessionId, atMs: t(msg.atMs) };
      default:
        return msg;
    }
  }
}

export function toCaptionLine(msg: CaptionEvent): CaptionLine {
  return {
    lang: msg.lang,
    seq: msg.seq,
    text: msg.text,
    kind: msg.kind,
    skipped: msg.audio?.skipped ?? false,
    atMs: msg.emittedAtMs,
  };
}

/** Subtítulos por idioma: línea en curso + finales (máx. 50), igual que hará el driver de LiveKit. */
export class CaptionBook {
  private current = new Map<Lang, CaptionLine | null>();
  private history = new Map<Lang, CaptionLine[]>();

  apply(msg: CaptionEvent): void {
    const line = toCaptionLine(msg);
    this.current.set(msg.lang, line);
    if (msg.kind === 'final') {
      const h = (this.history.get(msg.lang) ?? []).filter((l) => l.seq !== msg.seq);
      h.push(line);
      this.history.set(msg.lang, h.slice(-HISTORY_MAX));
    }
  }

  currentOf(lang: Lang): CaptionLine | null {
    return this.current.get(lang) ?? null;
  }

  historyOf(lang: Lang): CaptionLine[] {
    return [...(this.history.get(lang) ?? [])];
  }

  clear(): void {
    this.current.clear();
    this.history.clear();
  }
}

export const MOCK_SESSION_ID = 'oviedo000001';
export const MOCK_JOIN_CODE = 'OVIEDO';
export const MOCK_TOUR = { title: 'Visita a la Catedral de Oviedo', city: 'Oviedo', guideName: 'Lucía' } as const;

/** Instante (ms) de la línea de tiempo con el que se congelan los escenarios estáticos: a mitad del discurso. */
export function freezePoint(timeline: Timeline): number {
  return Math.round(timeline.durationMs * 0.55);
}

export function lastStatus(timeline: Timeline, atMs = Number.POSITIVE_INFINITY): StatusEvent | null {
  let found: StatusEvent | null = null;
  for (const e of timeline.entries) if (e.atMs <= atMs && e.message.type === 'status') found = e.message;
  return found;
}

/** Resumen verosímil a partir del último status de la línea de tiempo. */
export function summaryFromTimeline(timeline: Timeline, sessionId: string, tourTitle: string): SessionSummary {
  const end = lastStatus(timeline);
  const startedAt = '2026-12-04T10:00:00.000Z';
  const langs: SessionSummary['langs'] = {};
  for (const [lang, s] of Object.entries(end?.langs ?? {})) {
    if (!s) continue;
    langs[lang as keyof typeof langs] = {
      listenersPeak: s.listeners,
      lagP50Ms: s.lagP50Ms,
      lagP95Ms: s.lagP95Ms,
      lagMaxMs: s.lagP95Ms + 400,
      segments: 9,
      droppedSegments: 0,
      ttsSeconds: 42,
      flags: 0,
    };
  }
  return {
    sessionId,
    tourTitle,
    state: 'ended',
    startedAt,
    endedAt: new Date(Date.parse(startedAt) + timeline.durationMs).toISOString(),
    durationSec: Math.round(timeline.durationMs / 1000),
    speakingSec: end?.speakingSec ?? 0,
    sourceListenersPeak: end?.sourceListeners ?? 0,
    langs,
    costUsd: end?.costUsd ?? 0,
    feedback: {
      count: 3,
      avg: 4.7,
      comments: [
        { lang: 'en', rating: 5, comment: 'Loved the Holy Chamber part!' },
        { lang: 'fr', rating: 5, comment: 'Très clair, merci.' },
        { lang: 'de', rating: 4, comment: 'Sehr interessant.' },
      ],
    },
  };
}

export async function loadDemoTimeline(): Promise<Timeline> {
  // import() dinámico: los ~60 KB de la demo solo se descargan en modo simulado.
  return (await import('./demo-timeline')).DEMO_TIMELINE;
}

/** Los mensajes deben cumplir SessionIdSchema aunque la URL traiga un id de prueba (p. ej. /p/x). */
export function mockSessionId(id: string | undefined): string {
  return id && /^[a-z0-9]{12}$/.test(id) ? id : MOCK_SESSION_ID;
}
