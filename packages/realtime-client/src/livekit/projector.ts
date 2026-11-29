// Driver LiveKit del proyector (plan A11): token de proyector (oculto, sin audio), carriles por idioma, resumen
// al terminar y replay sin red (src/replay/replay-player.ts).
import {
  ApiError,
  decodeMessage,
  type JoinInfo,
  type Lang,
  type RealtimeMessage,
  type SessionSummary,
  type StatusEvent,
  type TargetLang,
} from '@radioguia/contracts';
import { DisconnectReason, type Room, RoomEvent } from 'livekit-client';
import type { LaneState, ProjectorActions, ProjectorState, ProjectorStatus } from '../api';
import { Store } from '../mock/core';
import { ReplayPlayer } from '../replay/replay-player';
import { CaptionsStore } from './captions-store';
import { createRestApi, type RealtimeApi } from './rest';
import { createRoom, type RoomFactory } from './room';

export const INITIAL_LIVEKIT_PROJECTOR_STATE: ProjectorState = {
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

export interface ProjectorDeps {
  api: RealtimeApi;
  createRoom: RoomFactory;
  replay: ReplayPlayer;
  origin: () => string;
}

export interface LiveKitProjectorOptions {
  sessionId: string;
  projectorKey: string;
  deps?: Partial<ProjectorDeps>;
}

export class LiveKitProjectorFeed {
  readonly store = new Store<ProjectorState>({ ...INITIAL_LIVEKIT_PROJECTOR_STATE });
  readonly actions: ProjectorActions;
  protected readonly deps: ProjectorDeps;
  private captions = new CaptionsStore();
  private room: Room | null = null;
  private info: JoinInfo | null = null;
  private lastStatus: StatusEvent | null = null;
  private hasSpoken = false;
  private replaying = false;
  private disposed = false;

  constructor(protected readonly opts: LiveKitProjectorOptions) {
    this.deps = {
      api: opts.deps?.api ?? createRestApi(),
      createRoom: opts.deps?.createRoom ?? (() => createRoom()),
      replay: opts.deps?.replay ?? new ReplayPlayer(),
      origin: opts.deps?.origin ?? (() => (typeof window === 'undefined' ? '' : window.location.origin)),
    };
    this.actions = {
      startReplay: () => void this.startReplay(),
      stopReplay: () => void this.stopReplay(),
      showSummary: () => void this.showSummary(),
    };
  }

  private get state(): ProjectorState {
    return this.store.get();
  }

  async init(): Promise<void> {
    // El replay se descarga ya: tiene que funcionar aunque luego se caiga la red.
    void this.deps.replay.preload();
    try {
      this.info = await this.deps.api.projectorInfo(this.opts.sessionId, this.opts.projectorKey);
    } catch (err) {
      this.store.set({ status: 'error', error: uiError(err) });
      return;
    }
    const info = this.info;
    this.store.set({
      tourTitle: info.tour.title,
      joinCode: info.joinCode,
      joinUrl: `${this.deps.origin()}/l/${info.joinCode}`,
      lanes: info.langs.map((lang) => emptyLane(lang)),
    });
    if (info.state === 'ended' || info.state === 'failed') {
      await this.showSummary();
      return;
    }
    await this.connect();
  }

  dispose(): void {
    this.disposed = true;
    this.deps.replay.dispose();
    void this.room?.disconnect();
    this.room = null;
  }

  private async connect(): Promise<void> {
    this.store.set({ status: 'connecting', error: null });
    try {
      const creds = await this.deps.api.projectorToken(this.opts.sessionId, this.opts.projectorKey);
      const room = this.deps.createRoom();
      room
        .on(RoomEvent.DataReceived, (payload) => {
          if (this.replaying) return;
          const msg = decodeMessage(payload);
          if (msg) this.onMessage(msg);
        })
        .on(RoomEvent.Disconnected, (reason) => this.onDisconnected(reason));
      await room.connect(creds.serverUrl, creds.token, { autoSubscribe: false });
      if (this.disposed || this.replaying) {
        void room.disconnect();
        return;
      }
      this.room = room;
      this.updateStatus();
    } catch (err) {
      this.store.set({ status: 'error', error: uiError(err) });
    }
  }

  private onDisconnected(reason?: DisconnectReason) {
    if (reason === DisconnectReason.CLIENT_INITIATED || this.replaying || this.disposed || !this.room) return;
    this.room = null;
    if (this.state.status === 'summary') return;
    setTimeout(() => void this.connect(), 1000);
  }

  // ---------------------------------------------------------------- mensajes
  private onMessage(msg: RealtimeMessage): void {
    if (msg.type === 'caption') {
      if (this.captions.apply(msg)) this.refreshLane(msg.lang);
      return;
    }
    if (msg.type !== 'status') return;
    this.lastStatus = msg;
    if (msg.guide.speaking) this.hasSpoken = true;
    this.refreshCounts(msg);
    if (msg.state === 'ended') {
      if (this.replaying) this.store.set({ summary: summaryFromStatus(msg, this.state.tourTitle) });
      else void this.showSummary();
      return;
    }
    this.updateStatus();
  }

  private refreshLane(lang: Lang) {
    this.store.set({
      lanes: this.state.lanes.map((l) =>
        l.lang === lang ? { ...l, current: this.captions.current(lang), history: this.captions.history(lang) } : l,
      ),
    });
  }

  private refreshCounts(s: StatusEvent) {
    const lanes = this.state.lanes.map((l) => {
      if (l.lang === 'es') return { ...l, listeners: s.sourceListeners, status: null };
      const ls = s.langs[l.lang as TargetLang] ?? null;
      return { ...l, listeners: ls?.listeners ?? 0, status: ls };
    });
    this.store.set({
      session: s,
      lanes,
      listenersTotal: lanes.reduce((a, l) => a + l.listeners, 0),
    });
  }

  private derivedStatus(): ProjectorStatus {
    if (this.replaying) return 'replay';
    if (this.state.status === 'summary') return 'summary';
    if (!this.room) return 'connecting';
    return this.hasSpoken ? 'live' : 'waiting';
  }

  private updateStatus() {
    const status = this.derivedStatus();
    if (status !== this.state.status) this.store.set({ status });
  }

  // ---------------------------------------------------------------- acciones
  /** Resumen del worker si el proyector tiene sesión de guía; si no (401/403), desde el último status. */
  async showSummary(): Promise<void> {
    let summary: SessionSummary | null = null;
    try {
      summary = await this.deps.api.sessionSummary(this.opts.sessionId);
    } catch {
      summary = this.lastStatus ? summaryFromStatus(this.lastStatus, this.state.tourTitle) : null;
    }
    summary ??= summaryFromStatus(null, this.state.tourTitle, this.opts.sessionId);
    this.store.set({ status: 'summary', summary });
    const room = this.room;
    this.room = null;
    void room?.disconnect();
  }

  async startReplay(): Promise<void> {
    if (this.replaying) return;
    this.replaying = true;
    const room = this.room;
    this.room = null;
    void room?.disconnect();
    this.captions = new CaptionsStore();
    this.hasSpoken = false;
    const langs = this.info?.langs ?? (['es', 'en', 'fr', 'de'] as Lang[]);
    this.store.set({ status: 'replay', summary: null, lanes: langs.map((l) => emptyLane(l)), listenersTotal: 0 });
    const sessionId = /^[a-z0-9]{12}$/.test(this.opts.sessionId) ? this.opts.sessionId : 'oviedo000001';
    await this.deps.replay.play({
      sessionId,
      onMessage: (m) => this.onMessage(m),
      onEnd: () => {
        if (!this.replaying) return;
        this.replaying = false;
        this.store.set({
          status: 'summary',
          summary: this.state.summary ?? summaryFromStatus(this.lastStatus, this.state.tourTitle, sessionId),
        });
      },
    });
  }

  async stopReplay(): Promise<void> {
    if (!this.replaying) return;
    this.deps.replay.stop();
    this.replaying = false;
    this.captions = new CaptionsStore();
    this.lastStatus = null;
    this.hasSpoken = false;
    this.store.set({ lanes: this.state.lanes.map((l) => emptyLane(l.lang)), summary: null, status: 'connecting' });
    await this.connect();
  }
}

function emptyLane(lang: Lang): LaneState {
  return { lang, current: null, history: [], status: null, listeners: 0 };
}

/** Resumen aproximado a partir del último `status` (cuando el proyector no puede pedir el del guía). */
export function summaryFromStatus(s: StatusEvent | null, tourTitle: string, sessionId?: string): SessionSummary {
  const langs: SessionSummary['langs'] = {};
  for (const [lang, ls] of Object.entries(s?.langs ?? {})) {
    if (!ls) continue;
    langs[lang as TargetLang] = {
      listenersPeak: ls.listeners,
      lagP50Ms: ls.lagP50Ms,
      lagP95Ms: ls.lagP95Ms,
      lagMaxMs: ls.lagP95Ms,
      segments: 0,
      droppedSegments: 0,
      ttsSeconds: 0,
      flags: 0,
    };
  }
  return {
    sessionId: s?.sessionId ?? sessionId ?? 'oviedo000001',
    tourTitle,
    state: 'ended',
    startedAt: null,
    endedAt: null,
    durationSec: s?.elapsedSec ?? 0,
    speakingSec: s?.speakingSec ?? 0,
    sourceListenersPeak: s?.sourceListeners ?? 0,
    langs,
    costUsd: s?.costUsd ?? 0,
    feedback: { count: 0, avg: null, comments: [] },
  };
}

function uiError(err: unknown) {
  if (err instanceof ApiError) return { code: err.code, message: err.message };
  return { code: 'CONNECTION', message: err instanceof Error ? err.message : String(err) };
}
