import type { JoinInfo, Lang, RealtimeMessage, StatusEvent, TargetLang, Timeline } from '@radioguia/contracts';
import type { ListenerActions, ListenerState, ListenerStatus, MockScenario } from '../api';
import {
  CaptionBook,
  type Clock,
  freezePoint,
  loadDemoTimeline,
  MOCK_SESSION_ID,
  MOCK_TOUR,
  realClock,
  Store,
  TimelinePlayer,
} from './core';
import { LISTENER_STATUSES } from './scenarios';
import { SyntheticVoice } from './synthetic-audio';

export const INITIAL_LISTENER_STATE: ListenerState = {
  status: 'loading',
  lang: 'en',
  joinInfo: null,
  current: null,
  history: [],
  langStatus: null,
  session: null,
  lagMs: null,
  audio: { playing: false, volume: 0.8, originalBackground: false, usingOriginal: false },
  wakeLock: 'released',
  reconnectAttempt: 0,
  error: null,
};

export function mockJoinInfo(joinCode: string, state: JoinInfo['state'] = 'live'): JoinInfo {
  return {
    sessionId: MOCK_SESSION_ID,
    joinCode,
    state,
    tour: { ...MOCK_TOUR },
    langs: ['es', 'en', 'fr', 'de'],
    tipUrl: 'https://example.com/propina/lucia',
    reviewUrl: 'https://example.com/resena/lucia',
  };
}

export interface MockListenerOptions {
  joinCode: string;
  initialLang?: Lang;
  scenario: MockScenario;
  speed?: number;
  mute?: boolean;
  clock?: Clock;
  timeline?: Timeline;
  /** Recibe cada mensaje emitido (tests). */
  onMessage?: (m: RealtimeMessage) => void;
}

/** Oyente simulado: implementa ListenerState/ListenerActions sin LiveKit. */
export class MockListenerSession {
  readonly store: Store<ListenerState>;
  private readonly book = new CaptionBook();
  private player: TimelinePlayer | null = null;
  private timeline: Timeline | null = null;
  private readonly clock: Clock;
  private readonly voice: SyntheticVoice;
  private started = false;
  private disposed = false;
  private timers: unknown[] = [];

  constructor(private readonly opts: MockListenerOptions) {
    this.clock = opts.clock ?? realClock;
    this.voice = new SyntheticVoice(opts.mute ?? typeof window === 'undefined');
    this.store = new Store({ ...INITIAL_LISTENER_STATE, lang: opts.initialLang ?? 'en' });
  }

  private get scenario(): ListenerStatus | 'demo' {
    const s = this.opts.scenario;
    return (LISTENER_STATUSES as readonly string[]).includes(s) ? (s as ListenerStatus) : 'demo';
  }

  async init(): Promise<void> {
    this.timeline = this.opts.timeline ?? (await loadDemoTimeline());
    if (this.disposed) return;
    const code = this.opts.joinCode.trim().toUpperCase();
    const scenario = this.scenario;
    this.player = new TimelinePlayer(this.timeline, {
      sessionId: MOCK_SESSION_ID,
      speed: this.opts.speed ?? 1,
      loop: true,
      clock: this.clock,
      onMessage: (m) => this.onMessage(m),
    });

    if (scenario === 'demo') {
      this.store.set({ status: 'ready', joinInfo: mockJoinInfo(code) });
      return;
    }
    if (scenario === 'live') {
      this.store.set({ joinInfo: mockJoinInfo(code) });
      this.started = true;
      this.store.set({ status: 'live', wakeLock: this.wakeLockState(), audio: this.audioState(true) });
      this.player.start();
      return;
    }
    this.freeze(scenario, code);
  }

  private wakeLockState(): ListenerState['wakeLock'] {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator ? 'active' : 'unsupported';
  }

  private audioState(playing: boolean): ListenerState['audio'] {
    const s = this.store.get();
    const degraded = s.langStatus?.mode === 'degraded';
    return { ...s.audio, playing, usingOriginal: s.lang === 'es' || degraded };
  }

  /** Congela el estado pedido con datos de ejemplo verosímiles (subtítulos de mitad del discurso). */
  private freeze(status: ListenerStatus, code: string): void {
    if (!this.player || !this.timeline) return;
    const sampleData = !['loading', 'not_found', 'scheduled', 'ready', 'unsupported', 'full'].includes(status);
    if (sampleData) {
      this.started = true;
      this.player.seek(freezePoint(this.timeline));
    }
    const joinInfo =
      status === 'not_found' || status === 'loading'
        ? null
        : mockJoinInfo(code, status === 'scheduled' ? 'scheduled' : status === 'ended' ? 'ended' : 'live');
    const errors: Partial<Record<ListenerStatus, { code: string; message: string }>> = {
      not_found: { code: 'NOT_FOUND', message: 'No encontramos este tour' },
      full: { code: 'SESSION_FULL', message: 'El grupo está completo' },
      unsupported: { code: 'UNSUPPORTED', message: 'Este navegador no puede reproducir audio en directo' },
      offline: { code: 'OFFLINE', message: 'Sin conexión' },
    };
    const s = this.store.get();
    const patch: Partial<ListenerState> = {
      status,
      joinInfo,
      error: errors[status] ?? null,
      reconnectAttempt: status === 'reconnecting' ? 2 : 0,
      wakeLock: sampleData ? 'active' : 'released',
      audio: {
        ...s.audio,
        playing: ['live', 'degraded', 'captions_only'].includes(status),
        usingOriginal: status === 'degraded' || s.lang === 'es',
      },
    };
    if (status === 'degraded' && s.langStatus)
      patch.langStatus = { ...s.langStatus, mode: 'degraded', ttsActive: false };
    if (status === 'captions_only' && s.langStatus)
      patch.langStatus = { ...s.langStatus, mode: 'captions_only', ttsActive: false };
    if (status === 'paused' && s.session) patch.session = { ...s.session, state: 'paused' };
    if (status === 'ended' && s.session) patch.session = { ...s.session, state: 'ended', endedReason: 'guide_ended' };
    this.store.set(patch);
  }

  private onMessage(m: RealtimeMessage): void {
    this.opts.onMessage?.(m);
    const s = this.store.get();
    if (m.type === 'caption') {
      this.book.apply(m);
      if (m.lang === s.lang) {
        this.store.set({ current: this.book.currentOf(s.lang), history: this.book.historyOf(s.lang) });
        if (m.kind === 'final' && m.audio && !m.audio.skipped && s.status === 'live' && s.audio.playing) {
          const delay = Math.max(0, m.audio.plannedStartMs - this.clock.now());
          this.later(() => this.voice.speak(m.lang, m.audio?.durationMs ?? 0), delay);
        }
      }
    } else if (m.type === 'status') {
      this.applyStatus(m);
    }
  }

  private applyStatus(m: StatusEvent): void {
    const s = this.store.get();
    const langStatus = s.lang === 'es' ? null : (m.langs[s.lang as TargetLang] ?? null);
    const patch: Partial<ListenerState> = {
      session: m,
      langStatus,
      lagMs: s.lang === 'es' ? null : (langStatus?.lagMs ?? null),
    };
    if (this.started && !['reconnecting', 'offline', 'backgrounded', 'audio_blocked'].includes(s.status)) {
      patch.status = this.deriveStatus(m, langStatus?.mode);
    }
    this.store.set(patch);
  }

  private deriveStatus(m: StatusEvent, mode: string | undefined): ListenerStatus {
    if (m.state === 'ended' || m.state === 'ending') return 'ended';
    if (m.state === 'paused') return 'paused';
    if (!m.guide.micPublished) return 'waiting_guide';
    if (mode === 'degraded') return 'degraded';
    if (mode === 'captions_only') return 'captions_only';
    return 'live';
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(this.clock.setTimeout(fn, ms));
  }

  readonly actions: ListenerActions = {
    start: async () => {
      const s = this.store.get();
      if (s.status !== 'ready' && s.status !== 'audio_blocked' && s.status !== 'backgrounded') return;
      const unlocked = await this.voice.unlock();
      this.store.set({ status: 'connecting', wakeLock: this.wakeLockState() });
      this.later(() => {
        this.started = true;
        this.store.set({ status: unlocked ? 'waiting_guide' : 'audio_blocked', audio: this.audioState(true) });
        this.player?.start();
      }, 800);
    },
    setLang: async (lang) => {
      const session = this.store.get().session;
      const langStatus = lang === 'es' ? null : (session?.langs[lang as TargetLang] ?? null);
      this.store.set({
        lang,
        current: this.book.currentOf(lang),
        history: this.book.historyOf(lang),
        langStatus,
        lagMs: lang === 'es' ? null : (langStatus?.lagMs ?? null),
      });
      this.store.set({ audio: this.audioState(this.store.get().audio.playing) });
    },
    setVolume: (v) => {
      this.voice.setVolume(v);
      this.store.set({ audio: { ...this.store.get().audio, volume: Math.min(1, Math.max(0, v)) } });
    },
    setOriginalBackground: (on) => {
      this.store.set({ audio: { ...this.store.get().audio, originalBackground: on } });
    },
    pauseLocal: () => {
      this.voice.setPaused(true);
      this.store.set({ audio: { ...this.store.get().audio, playing: false } });
    },
    resumeLocal: async () => {
      const s = this.store.get();
      await this.voice.unlock();
      this.voice.setPaused(false);
      const status: ListenerStatus = s.status === 'audio_blocked' || s.status === 'backgrounded' ? 'live' : s.status;
      this.store.set({ status, audio: { ...s.audio, playing: true } });
    },
    flag: () => {
      // En el simulador no hay worker que cuente las marcas: se ignora.
    },
    leave: async () => {
      this.player?.stop();
      this.started = false;
      this.store.set({ status: 'ready', wakeLock: 'released', audio: { ...this.store.get().audio, playing: false } });
    },
  };

  dispose(): void {
    this.disposed = true;
    this.player?.stop();
    for (const t of this.timers) this.clock.clearTimeout(t);
    this.voice.dispose();
  }
}
