// Driver LiveKit de la consola del guía (plan A10). Implementa GuideState/GuideActions de src/api.ts.
import {
  ApiError,
  type ControlCommand,
  decodeMessage,
  encodeMessage,
  type LiveKitCredentials,
  type RealtimeMessage,
  type StatusEvent,
  type TargetLang,
  TOPIC,
  TRACK,
} from '@radioguia/contracts';
import {
  ConnectionState,
  DisconnectReason,
  type LocalAudioTrack,
  type RemoteAudioTrack,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
  RoomEvent,
  Track,
} from 'livekit-client';
import type { GuideActions, GuideState, GuideStatus, PreflightCheck, PreflightCheckId } from '../api';
import { Store } from '../mock/core';
import { type AudioSink, createAudioSink } from './audio';
import { CaptionsStore } from './captions-store';
import {
  createLevelMeter,
  createMicTrack,
  dbfsToUnit,
  type LevelMeter,
  type MeterFactory,
  MIC_PUBLISH,
  type MicFactory,
} from './mic';
import { Reconnector } from './reconnect';
import { createRestApi, type RealtimeApi } from './rest';
import { createRoom, type RoomFactory } from './room';
import { createWakeLock, type WakeLockPort } from './wake-lock';

const CHECK_IDS: PreflightCheckId[] = ['mic_permission', 'mic_level', 'livekit', 'worker', 'wake_lock'];
const pending = (): PreflightCheck[] => CHECK_IDS.map((id) => ({ id, state: 'pending' }));

export const INITIAL_LIVEKIT_GUIDE_STATE: GuideState = {
  status: 'idle',
  checks: pending(),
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

export const METER_INTERVAL_MS = 33;
/** mic_level: más de −40 dBFS durante 300 ms seguidos. */
export const MIC_OK_DBFS = -40;
export const MIC_OK_MS = 300;
export const MIC_LEVEL_TIMEOUT_MS = 10_000;
/** speaking local: más de −45 dBFS durante 200 ms. */
export const SPEAKING_DBFS = -45;
export const SPEAKING_MS = 200;
export const WORKER_LIVE_TIMEOUT_MS = 8000;
/** Sin `status` durante este tiempo → worker_down y `startSession` cada WORKER_RETRY_MS. */
export const WORKER_SILENCE_MS = 10_000;
export const WORKER_RETRY_MS = 10_000;
export const END_WAIT_MS = 6000;

export interface GuideDeps {
  api: RealtimeApi;
  createRoom: RoomFactory;
  createMic: MicFactory;
  createMeter: MeterFactory;
  audio: AudioSink;
  wakeLock: WakeLockPort;
  now: () => number;
}

export interface LiveKitGuideOptions {
  sessionId: string;
  deps?: Partial<GuideDeps>;
}

export class LiveKitGuideBroadcast {
  readonly store = new Store<GuideState>({ ...INITIAL_LIVEKIT_GUIDE_STATE, checks: pending() });
  readonly actions: GuideActions;
  protected readonly deps: GuideDeps;
  protected readonly captions = new CaptionsStore();
  protected room: Room | null = null;
  protected mic: LocalAudioTrack | null = null;
  private meter: LevelMeter | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  protected lastStatus: StatusEvent | null = null;
  private lastStatusAt = 0;
  private lastRestartAt = 0;
  private aboveOkMs = 0;
  private speakingMs = 0;
  private quietMs = 0;
  protected published = false;
  protected reconnecting = false;
  private workerDown = false;
  private ending = false;
  private ended = false;
  private disposed = false;
  /** Reintentos escalonados tras una desconexión no pedida (mismo esquema que el oyente). */
  protected readonly reconnector = new Reconnector({
    attempt: async () => {
      if (this.ended || this.disposed) return true;
      try {
        await this.connect(await this.deps.api.guideToken(this.opts.sessionId));
        return true;
      } catch (err) {
        // 409: la sesión ya no admite al guía (terminó): no tiene sentido seguir.
        return err instanceof ApiError && err.status === 409;
      }
    },
    canRetry: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    onRecovered: () => {
      this.reconnecting = false;
      this.updateStatus();
    },
  });
  /** Esperas por un `status`: devuelven true cuando ya no hace falta seguir llamándolas. */
  private statusWaiters: ((s: StatusEvent) => boolean)[] = [];

  constructor(protected readonly opts: LiveKitGuideOptions) {
    this.deps = {
      api: opts.deps?.api ?? createRestApi(),
      createRoom: opts.deps?.createRoom ?? (() => createRoom()),
      createMic: opts.deps?.createMic ?? createMicTrack,
      createMeter: opts.deps?.createMeter ?? createLevelMeter,
      audio: opts.deps?.audio ?? createAudioSink(),
      wakeLock: opts.deps?.wakeLock ?? createWakeLock(),
      now: opts.deps?.now ?? (() => Date.now()),
    };
    this.deps.wakeLock.onChange((wakeLock) => this.store.set({ wakeLock }));
    this.actions = {
      runPreflight: () => this.runPreflight(),
      goLive: () => this.goLive(),
      setMuted: (m) => this.setMuted(m),
      pause: () => this.control('pause'),
      resume: () => this.control('resume'),
      monitor: (l) => this.monitor(l),
      end: () => this.end(),
    };
  }

  protected get state(): GuideState {
    return this.store.get();
  }

  async init(): Promise<void> {}

  dispose(): void {
    this.reconnector.stop();
    this.disposed = true;
    this.stopMeter();
    this.stopWatchdog();
    this.mic?.stop();
    this.mic = null;
    void this.room?.disconnect();
    this.room = null;
    this.deps.audio.dispose();
    void this.deps.wakeLock.release();
  }

  private setCheck(id: PreflightCheckId, state: PreflightCheck['state'], detail?: string) {
    this.store.set({
      checks: this.state.checks.map((c) => (c.id === id ? { id, state, ...(detail ? { detail } : {}) } : c)),
    });
  }

  // ---------------------------------------------------------------- preflight
  async runPreflight(): Promise<void> {
    this.deps.audio.unlock();
    this.store.set({ status: 'preflight', checks: pending(), error: null });

    // 1. Permiso de micrófono (la misma pista se publicará en goLive).
    if (!this.mic) {
      try {
        this.mic = await this.deps.createMic();
      } catch (err) {
        this.setCheck('mic_permission', 'fail', micErrorDetail(err));
        this.store.set({ status: 'error', error: { code: 'MIC_PERMISSION', message: micErrorDetail(err) } });
        return;
      }
    }
    this.setCheck('mic_permission', 'ok');
    this.startMeter();

    // 2–4 en paralelo: nivel del micro, sala y worker.
    const level = this.checkMicLevel();
    const connected = await this.checkLiveKit();
    const worker = connected ? this.checkWorker() : Promise.resolve(false);
    const [levelOk, workerOk] = await Promise.all([level, worker]);

    // 5. Wake lock: solo avisa.
    const wl = await this.deps.wakeLock.request();
    this.store.set({ wakeLock: wl });
    this.setCheck('wake_lock', wl === 'active' ? 'ok' : 'warn', wl === 'active' ? undefined : wakeLockDetail(wl));

    if (this.disposed) return;
    if (levelOk && connected && workerOk) {
      this.store.set({ status: 'ready' });
      this.startWatchdog();
    } else {
      this.store.set({ status: 'error', error: { code: 'PREFLIGHT', message: 'Alguna comprobación ha fallado' } });
    }
  }

  private checkMicLevel(): Promise<boolean> {
    this.aboveOkMs = 0;
    return new Promise((resolve) => {
      const started = this.deps.now();
      const t = setInterval(() => {
        if (this.aboveOkMs >= MIC_OK_MS) {
          clearInterval(t);
          this.setCheck('mic_level', 'ok');
          resolve(true);
        } else if (this.deps.now() - started > MIC_LEVEL_TIMEOUT_MS || this.disposed) {
          clearInterval(t);
          this.setCheck('mic_level', 'fail', 'No llega sonido: habla cerca del micrófono y vuelve a probar');
          resolve(false);
        }
      }, 50);
    });
  }

  private async checkLiveKit(): Promise<boolean> {
    const t0 = this.deps.now();
    try {
      const started = await this.deps.api.startSession(this.opts.sessionId);
      await this.connect(started.guide);
      this.setCheck('livekit', 'ok', `Conexión en ${Math.round(this.deps.now() - t0)} ms`);
      return true;
    } catch (err) {
      this.setCheck('livekit', 'fail', err instanceof ApiError ? err.message : 'No se pudo conectar con la sala');
      return false;
    }
  }

  private async checkWorker(): Promise<boolean> {
    const live = (s: StatusEvent | null) => s?.state === 'live' || s?.state === 'paused';
    if (live(this.lastStatus)) {
      this.setCheck('worker', 'ok');
      return true;
    }
    const ok = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), WORKER_LIVE_TIMEOUT_MS);
      const waiter = (s: StatusEvent) => {
        if (!live(s)) return false;
        clearTimeout(timer);
        resolve(true);
        return true;
      };
      this.statusWaiters.push(waiter);
    });
    this.setCheck('worker', ok ? 'ok' : 'fail', ok ? undefined : 'El traductor no responde');
    return ok;
  }

  protected async connect(creds: LiveKitCredentials): Promise<void> {
    const room = this.deps.createRoom();
    this.wireRoom(room);
    await room.connect(creds.serverUrl, creds.token, { autoSubscribe: false });
    this.room = room;
    await room.startAudio().catch(() => undefined);
    if (this.published && this.mic) await room.localParticipant.publishTrack(this.mic, MIC_PUBLISH);
  }

  // ---------------------------------------------------------------- emisión
  async goLive(): Promise<void> {
    if (!this.room || !this.mic) throw new Error('Haz la comprobación antes de emitir');
    if (!this.published) {
      await this.room.localParticipant.publishTrack(this.mic, MIC_PUBLISH);
      this.published = true;
    }
    this.updateStatus();
  }

  setMuted(muted: boolean): void {
    if (!this.mic) return;
    void (muted ? this.mic.mute() : this.mic.unmute());
    this.store.set({ micMuted: muted, ...(muted ? { speaking: false } : {}) });
    this.updateStatus();
  }

  private control(action: 'pause' | 'resume'): void {
    const room = this.room;
    if (!room || room.state !== ConnectionState.Connected) return;
    const msg: ControlCommand = { v: 1, type: 'control', action, atMs: this.deps.now() };
    void room.localParticipant
      .publishData(new Uint8Array(encodeMessage(msg)), {
        reliable: true,
        topic: TOPIC.control,
        destinationIdentities: ['translator'],
      })
      .catch(() => undefined);
  }

  monitor(lang: TargetLang | null): void {
    this.store.set({ monitoringLang: lang });
    this.reconcileSubscriptions();
    if (!lang) this.deps.audio.detach('main');
  }

  async end(): Promise<void> {
    if (this.ended) return;
    this.ending = true;
    this.updateStatus();
    try {
      await this.deps.api.endSession(this.opts.sessionId);
    } catch {
      // aunque falle, se corta la emisión
    }
    if (this.lastStatus?.state !== 'ended' && this.room) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, END_WAIT_MS);
        this.statusWaiters.push((s) => {
          if (s.state !== 'ended') return false;
          clearTimeout(timer);
          resolve();
          return true;
        });
      });
    }
    this.finish();
  }

  private finish() {
    this.reconnector.stop();
    this.ended = true;
    this.ending = false;
    this.stopWatchdog();
    this.stopMeter();
    this.mic?.stop();
    this.mic = null;
    const room = this.room;
    this.room = null;
    void room?.disconnect();
    void this.deps.wakeLock.release();
    this.store.set({ status: 'ended', speaking: false, micLevel: 0, wakeLock: 'released' });
  }

  // ---------------------------------------------------------------- sala
  protected wireRoom(room: Room): void {
    room
      .on(RoomEvent.DataReceived, (payload) => {
        const msg = decodeMessage(payload);
        if (msg) this.onMessage(msg);
      })
      .on(RoomEvent.TrackPublished, () => this.reconcileSubscriptions())
      .on(RoomEvent.TrackSubscribed, (track, pub) => this.onTrackSubscribed(track, pub))
      .on(RoomEvent.Reconnecting, () => {
        this.reconnecting = true;
        this.updateStatus();
      })
      .on(RoomEvent.Reconnected, () => {
        this.reconnecting = false;
        this.updateStatus();
      })
      .on(RoomEvent.Disconnected, (reason) => this.onDisconnected(reason));
  }

  /** Desconexión no pedida: `reconnecting` y reintentos con token nuevo; el micro se vuelve a publicar. */
  protected onDisconnected(reason?: DisconnectReason): void {
    if (reason === DisconnectReason.CLIENT_INITIATED || this.ended || !this.room) return;
    this.room = null;
    this.reconnecting = true;
    this.updateStatus();
    this.reconnector.start();
  }

  protected reconcileSubscriptions(): void {
    const room = this.room;
    if (!room) return;
    const lang = this.state.monitoringLang;
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (p.identity !== 'translator' || pub.kind !== Track.Kind.Audio) continue;
        const want = lang !== null && pub.trackName === TRACK.translated(lang);
        if (pub.isSubscribed !== want) pub.setSubscribed(want);
      }
    }
  }

  private onTrackSubscribed(track: RemoteTrack, pub: RemoteTrackPublication) {
    const lang = this.state.monitoringLang;
    if (!lang || pub.trackName !== TRACK.translated(lang) || track.kind !== Track.Kind.Audio) return;
    this.deps.audio.attach('main', track as RemoteAudioTrack);
    this.deps.audio.setVolume('main', 1);
  }

  protected onMessage(msg: RealtimeMessage): void {
    if (msg.type === 'caption') {
      if (msg.lang === 'es' && this.captions.apply(msg)) this.store.set({ sourceCaption: this.captions.current('es') });
      return;
    }
    if (msg.type !== 'status') return;
    this.lastStatus = msg;
    this.lastStatusAt = this.deps.now();
    this.workerDown = false;
    this.store.set({ session: msg, elapsedSec: msg.elapsedSec });
    this.statusWaiters = this.statusWaiters.filter((w) => !w(msg));
    if (msg.state === 'ended' && !this.ending && this.published) this.finish();
    else this.updateStatus();
  }

  // ---------------------------------------------------------------- vigilante del worker (§5)
  private startWatchdog() {
    this.stopWatchdog();
    this.lastStatusAt = this.deps.now();
    this.watchdog = setInterval(() => void this.watchdogTick(), 1000);
  }

  private stopWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  /** Un paso del vigilante (público para los tests). */
  async watchdogTick(): Promise<void> {
    if (this.ended || this.ending) return;
    const now = this.deps.now();
    if (now - this.lastStatusAt < WORKER_SILENCE_MS) return;
    if (!this.workerDown) {
      this.workerDown = true;
      this.updateStatus();
    }
    if (now - this.lastRestartAt >= WORKER_RETRY_MS) {
      this.lastRestartAt = now;
      await this.deps.api.startSession(this.opts.sessionId).catch(() => undefined);
    }
  }

  // ---------------------------------------------------------------- nivel del micro
  private startMeter() {
    if (this.meterTimer || !this.mic) return;
    this.meter = this.deps.createMeter(this.mic.mediaStreamTrack);
    this.meterTimer = setInterval(() => this.meterTick(METER_INTERVAL_MS), METER_INTERVAL_MS);
  }

  private stopMeter() {
    if (this.meterTimer) clearInterval(this.meterTimer);
    this.meterTimer = null;
    this.meter?.stop();
    this.meter = null;
  }

  /** Un paso del medidor (público para los tests). */
  meterTick(dtMs: number): void {
    const db = this.state.micMuted ? Number.NEGATIVE_INFINITY : (this.meter?.readDbfs() ?? Number.NEGATIVE_INFINITY);
    this.aboveOkMs = db > MIC_OK_DBFS ? this.aboveOkMs + dtMs : 0;
    if (db > SPEAKING_DBFS) {
      this.speakingMs += dtMs;
      this.quietMs = 0;
    } else {
      this.quietMs += dtMs;
      this.speakingMs = 0;
    }
    let speaking = this.state.speaking;
    if (!speaking && this.speakingMs >= SPEAKING_MS) speaking = true;
    else if (speaking && this.quietMs >= SPEAKING_MS * 2) speaking = false;
    this.store.set({ micLevel: dbfsToUnit(db), speaking });
  }

  // ---------------------------------------------------------------- estado derivado
  protected derivedStatus(): GuideStatus {
    if (this.ended) return 'ended';
    if (this.ending) return 'ending';
    if (this.reconnecting) return 'reconnecting';
    if (!this.published)
      return this.state.status === 'preflight' || this.state.status === 'error' ? this.state.status : 'ready';
    if (this.workerDown) return 'worker_down';
    if (this.lastStatus?.state === 'paused') return 'paused';
    if (this.state.micMuted) return 'mic_muted';
    return 'live';
  }

  protected updateStatus(): void {
    const status = this.derivedStatus();
    if (status !== this.state.status) this.store.set({ status });
  }
}

function micErrorDetail(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'Permiso de micrófono denegado';
  if (name === 'NotFoundError') return 'No se encuentra ningún micrófono';
  return 'No se pudo abrir el micrófono';
}

function wakeLockDetail(s: string): string {
  return s === 'unsupported'
    ? 'Este navegador no puede mantener la pantalla encendida'
    : 'No se pudo mantener la pantalla encendida';
}
