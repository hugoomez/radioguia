import type { RealtimeMessage, StatusEvent, Timeline } from '@radioguia/contracts';
import type { GuideActions, GuideState, GuideStatus, MockScenario, PreflightCheck, PreflightCheckId } from '../api';
import {
  CaptionBook,
  type Clock,
  freezePoint,
  loadDemoTimeline,
  mockSessionId,
  realClock,
  Store,
  TimelinePlayer,
} from './core';
import { GUIDE_STATUSES } from './scenarios';

const CHECK_IDS: PreflightCheckId[] = ['mic_permission', 'mic_level', 'livekit', 'worker', 'wake_lock'];
const pendingChecks = (): PreflightCheck[] => CHECK_IDS.map((id) => ({ id, state: 'pending' }));
const okChecks = (): PreflightCheck[] =>
  CHECK_IDS.map((id) => ({ id, state: 'ok', ...(id === 'livekit' && { detail: 'RTT 48 ms' }) }));

export const INITIAL_GUIDE_STATE: GuideState = {
  status: 'idle',
  checks: pendingChecks(),
  micLevel: 0,
  micMuted: false,
  speaking: false,
  session: null,
  sourceCaption: null,
  monitoringLang: null,
  elapsedSec: 0,
  wakeLock: 'released',
  error: null,
};

export interface MockGuideOptions {
  sessionId: string;
  scenario: MockScenario;
  speed?: number;
  clock?: Clock;
  timeline?: Timeline;
  onMessage?: (m: RealtimeMessage) => void;
}

/** Consola del guía simulada. */
export class MockGuideBroadcast {
  readonly store = new Store<GuideState>({ ...INITIAL_GUIDE_STATE });
  private readonly book = new CaptionBook();
  private player: TimelinePlayer | null = null;
  private timeline: Timeline | null = null;
  private readonly clock: Clock;
  private meter: unknown = null;
  private timers: unknown[] = [];
  private disposed = false;
  private phase = 0;

  constructor(private readonly opts: MockGuideOptions) {
    this.clock = opts.clock ?? realClock;
  }

  private get scenario(): GuideStatus | 'demo' {
    const s = this.opts.scenario;
    return (GUIDE_STATUSES as readonly string[]).includes(s) ? (s as GuideStatus) : 'demo';
  }

  async init(): Promise<void> {
    this.timeline = this.opts.timeline ?? (await loadDemoTimeline());
    if (this.disposed) return;
    this.player = new TimelinePlayer(this.timeline, {
      sessionId: mockSessionId(this.opts.sessionId),
      speed: this.opts.speed ?? 1,
      loop: true,
      clock: this.clock,
      onMessage: (m) => this.onMessage(m),
    });
    const scenario = this.scenario;
    if (scenario === 'demo' || scenario === 'idle') return;
    if (scenario === 'live') {
      this.store.set({ status: 'live', checks: okChecks(), wakeLock: 'active' });
      this.player.start();
      this.startMeter();
      return;
    }
    if (scenario === 'preflight') {
      this.store.set({
        status: 'preflight',
        checks: CHECK_IDS.map((id, i) => ({ id, state: i < 2 ? 'ok' : 'pending' })),
      });
      return;
    }
    if (scenario === 'ready' || scenario === 'connecting') {
      this.store.set({ status: scenario, checks: okChecks(), wakeLock: 'active' });
      return;
    }
    // Estados de directo congelados con datos de mitad del discurso.
    this.player.seek(freezePoint(this.timeline));
    const s = this.store.get();
    const patch: Partial<GuideState> = { status: scenario, checks: okChecks(), wakeLock: 'active', micLevel: 0.35 };
    if (scenario === 'mic_muted') Object.assign(patch, { micMuted: true, micLevel: 0, speaking: false });
    if (scenario === 'paused' && s.session) patch.session = { ...s.session, state: 'paused' };
    if (scenario === 'worker_down')
      patch.error = {
        code: 'WORKER_UNAVAILABLE',
        message: 'La traducción no está disponible; los oyentes oyen tu voz original',
      };
    if (scenario === 'reconnecting')
      patch.error = { code: 'RECONNECTING', message: 'Reconectando… tu voz no se está enviando' };
    if (scenario === 'error')
      patch.error = { code: 'MIC_PERMISSION', message: 'No tenemos permiso para usar el micrófono' };
    if (scenario === 'ending' && s.session) patch.session = { ...s.session, state: 'ending' };
    if (scenario === 'ended' && s.session) patch.session = { ...s.session, state: 'ended', endedReason: 'guide_ended' };
    this.store.set(patch);
  }

  private onMessage(m: RealtimeMessage): void {
    this.opts.onMessage?.(m);
    if (m.type === 'caption') {
      this.book.apply(m);
      if (m.lang === 'es') this.store.set({ sourceCaption: this.book.currentOf('es') });
    } else if (m.type === 'status') {
      this.applyStatus(m);
    }
  }

  private applyStatus(m: StatusEvent): void {
    const s = this.store.get();
    this.store.set({
      session: s.status === 'paused' ? { ...m, state: 'paused' } : m,
      speaking: !s.micMuted && m.guide.speaking,
      elapsedSec: m.elapsedSec,
    });
  }

  /** Nivel de micro ~30 Hz: voz cuando el guía habla, ruido de fondo si no. */
  private startMeter(): void {
    if (this.meter !== null) return;
    this.meter = this.clock.setInterval(() => {
      const s = this.store.get();
      this.phase += 1;
      const voice = s.speaking ? 0.45 + 0.3 * Math.abs(Math.sin(this.phase / 3)) : 0.04;
      this.store.set({ micLevel: s.micMuted || s.status === 'paused' ? 0 : Math.round(voice * 100) / 100 });
    }, 33);
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(this.clock.setTimeout(fn, ms));
  }

  readonly actions: GuideActions = {
    runPreflight: async () => {
      const s = this.store.get();
      if (s.status !== 'idle' && s.status !== 'error') return;
      this.store.set({ status: 'preflight', checks: pendingChecks(), error: null });
      CHECK_IDS.forEach((id, i) => {
        this.later(
          () => {
            const checks = this.store
              .get()
              .checks.map((c) =>
                c.id === id ? { ...c, state: 'ok' as const, ...(id === 'livekit' && { detail: 'RTT 48 ms' }) } : c,
              );
            const done = checks.every((c) => c.state !== 'pending');
            this.store.set({ checks, ...(done && { status: 'ready', wakeLock: 'active' }) });
          },
          (i + 1) * 400,
        );
      });
    },
    goLive: async () => {
      if (this.store.get().status !== 'ready') return;
      this.store.set({ status: 'connecting' });
      this.later(() => {
        this.store.set({ status: 'live' });
        this.player?.start();
        this.startMeter();
      }, 300);
    },
    setMuted: (muted) => {
      const s = this.store.get();
      if (!['live', 'mic_muted'].includes(s.status)) return this.store.set({ micMuted: muted });
      this.store.set({
        micMuted: muted,
        status: muted ? 'mic_muted' : 'live',
        ...(muted && { speaking: false, micLevel: 0 }),
      });
    },
    pause: () => {
      const s = this.store.get();
      if (!['live', 'mic_muted'].includes(s.status)) return;
      this.player?.pause();
      this.store.set({ status: 'paused', ...(s.session && { session: { ...s.session, state: 'paused' } }) });
    },
    resume: () => {
      const s = this.store.get();
      if (s.status !== 'paused') return;
      this.store.set({
        status: s.micMuted ? 'mic_muted' : 'live',
        ...(s.session && { session: { ...s.session, state: 'live' } }),
      });
      this.player?.start();
    },
    monitor: (lang) => this.store.set({ monitoringLang: lang }),
    end: async () => {
      const s = this.store.get();
      if (s.status === 'ended' || s.status === 'ending') return;
      this.player?.stop();
      this.store.set({ status: 'ending', ...(s.session && { session: { ...s.session, state: 'ending' } }) });
      this.later(() => {
        const cur = this.store.get();
        this.store.set({
          status: 'ended',
          micLevel: 0,
          speaking: false,
          wakeLock: 'released',
          ...(cur.session && { session: { ...cur.session, state: 'ended', endedReason: 'guide_ended' } }),
        });
        if (this.meter !== null) this.clock.clearInterval(this.meter);
        this.meter = null;
      }, 1000);
    },
  };

  dispose(): void {
    this.disposed = true;
    this.player?.stop();
    if (this.meter !== null) this.clock.clearInterval(this.meter);
    for (const t of this.timers) this.clock.clearTimeout(t);
  }
}
