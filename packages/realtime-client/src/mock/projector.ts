import type { Lang, RealtimeMessage, StatusEvent, TargetLang, Timeline } from '@radioguia/contracts';
import type { LaneState, MockScenario, ProjectorActions, ProjectorState, ProjectorStatus } from '../api';
import {
  CaptionBook,
  type Clock,
  loadDemoTimeline,
  MOCK_JOIN_CODE,
  MOCK_TOUR,
  mockSessionId,
  realClock,
  Store,
  summaryFromTimeline,
  TimelinePlayer,
} from './core';
import { PROJECTOR_STATUSES } from './scenarios';

const LANES: Lang[] = ['es', 'en', 'fr', 'de'];

export const INITIAL_PROJECTOR_STATE: ProjectorState = {
  status: 'connecting',
  tourTitle: '',
  joinCode: '',
  joinUrl: '',
  lanes: [],
  session: null,
  summary: null,
  listenersTotal: 0,
  error: null,
};

export interface MockProjectorOptions {
  sessionId: string;
  scenario: MockScenario;
  speed?: number;
  clock?: Clock;
  timeline?: Timeline;
  origin?: string;
  onMessage?: (m: RealtimeMessage) => void;
}

/** Proyector simulado: carriles es/en/fr/de, waiting → live → summary. */
export class MockProjectorFeed {
  readonly store = new Store<ProjectorState>({ ...INITIAL_PROJECTOR_STATE });
  private readonly book = new CaptionBook();
  private player: TimelinePlayer | null = null;
  private timeline: Timeline | null = null;
  private readonly clock: Clock;
  private disposed = false;

  constructor(private readonly opts: MockProjectorOptions) {
    this.clock = opts.clock ?? realClock;
  }

  private get scenario(): ProjectorStatus | 'demo' {
    const s = this.opts.scenario;
    return (PROJECTOR_STATUSES as readonly string[]).includes(s) ? (s as ProjectorStatus) : 'demo';
  }

  private emptyLanes(): LaneState[] {
    return LANES.map((lang) => ({ lang, current: null, history: [], status: null, listeners: 0 }));
  }

  private makePlayer(timeline: Timeline, loop: boolean): TimelinePlayer {
    return new TimelinePlayer(timeline, {
      sessionId: mockSessionId(this.opts.sessionId),
      speed: this.opts.speed ?? 1,
      loop,
      clock: this.clock,
      onMessage: (m) => this.onMessage(m),
      onEnd: () => {
        if (!loop) this.actions.showSummary();
      },
    });
  }

  async init(): Promise<void> {
    this.timeline = this.opts.timeline ?? (await loadDemoTimeline());
    if (this.disposed) return;
    const origin =
      this.opts.origin ?? (typeof window === 'undefined' ? 'http://localhost:3000' : window.location.origin);
    this.store.set({
      tourTitle: MOCK_TOUR.title,
      joinCode: MOCK_JOIN_CODE,
      joinUrl: `${origin}/l/${MOCK_JOIN_CODE}`,
      lanes: this.emptyLanes(),
    });
    this.player = this.makePlayer(this.timeline, true);
    const scenario = this.scenario;
    switch (scenario) {
      case 'demo':
        this.store.set({ status: 'waiting' });
        this.player.start();
        return;
      case 'live':
        this.store.set({ status: 'live' });
        this.player.start();
        return;
      case 'replay':
        this.actions.startReplay();
        return;
      case 'summary':
        this.player.seek(this.timeline.durationMs);
        this.actions.showSummary();
        return;
      case 'waiting':
        this.player.seek(1000);
        this.store.set({ status: 'waiting' });
        this.setListeners({ es: 2, en: 4, fr: 3, de: 2 });
        return;
      case 'error':
        this.store.set({ status: 'error', error: { code: 'FORBIDDEN', message: 'Clave de proyector no válida' } });
        return;
      case 'connecting':
        return;
    }
  }

  private setListeners(counts: Partial<Record<Lang, number>>): void {
    const lanes = this.store.get().lanes.map((l) => ({ ...l, listeners: counts[l.lang] ?? l.listeners }));
    this.store.set({ lanes, listenersTotal: lanes.reduce((s, l) => s + l.listeners, 0) });
  }

  private onMessage(m: RealtimeMessage): void {
    this.opts.onMessage?.(m);
    if (m.type === 'caption') {
      this.book.apply(m);
      this.store.set({
        lanes: this.store
          .get()
          .lanes.map((l) =>
            l.lang === m.lang
              ? { ...l, current: this.book.currentOf(l.lang), history: this.book.historyOf(l.lang) }
              : l,
          ),
      });
    } else if (m.type === 'status') {
      this.applyStatus(m);
    }
  }

  private applyStatus(m: StatusEvent): void {
    const s = this.store.get();
    const lanes = s.lanes.map((l) => {
      const status = l.lang === 'es' ? null : (m.langs[l.lang as TargetLang] ?? null);
      return { ...l, status, listeners: l.lang === 'es' ? m.sourceListeners : (status?.listeners ?? 0) };
    });
    const patch: Partial<ProjectorState> = {
      session: m,
      lanes,
      listenersTotal: lanes.reduce((sum, l) => sum + l.listeners, 0),
    };
    if (s.status === 'waiting' && m.guide.speaking) patch.status = 'live';
    this.store.set(patch);
  }

  readonly actions: ProjectorActions = {
    startReplay: () => {
      if (!this.timeline) return;
      this.player?.stop();
      this.book.clear();
      this.store.set({ status: 'replay', lanes: this.emptyLanes(), listenersTotal: 0, summary: null });
      this.player = this.makePlayer(this.timeline, false);
      this.player.start();
    },
    stopReplay: () => {
      if (!this.timeline || this.store.get().status !== 'replay') return;
      this.player?.stop();
      this.player = this.makePlayer(this.timeline, true);
      this.store.set({ status: 'live' });
      this.player.start();
    },
    showSummary: () => {
      if (!this.timeline) return;
      this.player?.pause();
      this.store.set({
        status: 'summary',
        summary: summaryFromTimeline(this.timeline, mockSessionId(this.opts.sessionId), MOCK_TOUR.title),
      });
    },
  };

  dispose(): void {
    this.disposed = true;
    this.player?.stop();
  }
}
