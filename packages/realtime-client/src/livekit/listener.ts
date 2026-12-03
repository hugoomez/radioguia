// Driver LiveKit del oyente (plan A09). Implementa ListenerState/ListenerActions de src/api.ts sobre livekit-client.
import {
  ApiError,
  decodeMessage,
  encodeMessage,
  type FlagEvent,
  type JoinInfo,
  type Lang,
  type RealtimeMessage,
  SOURCE_LANG,
  type StatusEvent,
  TargetLangSchema,
  TOPIC,
  TRACK,
} from '@radioguia/contracts';
import {
  ConnectionState,
  DisconnectReason,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
  RoomEvent,
  Track,
} from 'livekit-client';
import type { ListenerActions, ListenerState, ListenerStatus } from '../api';
import { Store } from '../mock/core';
import { type AudioSink, createAudioSink } from './audio';
import { fetchBackfill } from './backfill';
import { CaptionsStore } from './captions-store';
import { CLOCK_RESYNC_MS, measureOffset } from './clock';
import { Reconnector } from './reconnect';
import { createRestApi, type RealtimeApi } from './rest';
import { createRoom, type RoomFactory } from './room';
import { getAnonId, isWebRtcSupported } from './support';
import { createBrowserEnvironment, type EnvironmentPort } from './visibility';
import { createWakeLock, type WakeLockPort } from './wake-lock';

export const INITIAL_LIVEKIT_LISTENER_STATE: ListenerState = {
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

/** Intervalo de consulta mientras la visita está programada. */
export const SCHEDULED_POLL_MS = 5000;
/**
 * Voz original si el guía habla y la traducción no suena durante este tiempo. Con 5 s saltaba en cualquier frase
 * larga (la traducción va 2–4 s por detrás) y el oyente se quedaba con el español (prueba del 3/12, Android). Si el
 * worker cae de verdad, el servidor lo avisa con `mode: 'degraded'` y el cambio es inmediato.
 */
export const FALLBACK_AFTER_MS = 15_000;
/** Vuelta a la traducción en cuanto vuelve a sonar (la traducción llega en frases con pausas: 2 s seguidos no llegaban). */
export const RECOVER_AFTER_MS = 500;
export const FALLBACK_TICK_MS = 500;
export const FLAG_MIN_INTERVAL_MS = 5000;
/** Volumen relativo de la voz original de fondo. */
export const ORIGINAL_BACKGROUND_GAIN = 0.15;

export interface ListenerDeps {
  api: RealtimeApi;
  createRoom: RoomFactory;
  audio: AudioSink;
  wakeLock: WakeLockPort;
  anonId: () => string;
  isSupported: () => boolean;
  now: () => number;
  env: EnvironmentPort;
}

export interface LiveKitListenerOptions {
  joinCode: string;
  initialLang?: Lang;
  deps?: Partial<ListenerDeps>;
}

type Timer = ReturnType<typeof setTimeout>;

export class LiveKitListenerSession {
  readonly store: Store<ListenerState>;
  readonly actions: ListenerActions;
  protected readonly deps: ListenerDeps;
  protected readonly captions = new CaptionsStore();
  protected room: Room | null = null;
  protected joinInfo: JoinInfo | null = null;
  protected lastStatus: StatusEvent | null = null;
  protected disposed = false;
  protected reconnecting = false;
  protected sessionEnded = false;
  protected userPaused = false;
  private pollTimer: Timer | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private silentWhileSpeakingMs = 0;
  private translatedOkMs = 0;
  /** Último subtítulo recibido en el idioma del oyente (reloj de `deps.now`). */
  private lastOwnCaptionAt = Number.NEGATIVE_INFINITY;
  private lastFlagAt = Number.NEGATIVE_INFINITY;
  /** El oyente quiere estar conectado (start sin leave): base para reconectar y para `backgrounded`. */
  protected wantConnected = false;
  protected offline = false;
  protected backgrounded = false;
  protected readonly reconnector: Reconnector;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private envOff: (() => void)[] = [];

  constructor(protected readonly opts: LiveKitListenerOptions) {
    this.deps = {
      api: opts.deps?.api ?? createRestApi(),
      createRoom: opts.deps?.createRoom ?? (() => createRoom({ webAudioMix: true })),
      audio: opts.deps?.audio ?? createAudioSink(),
      wakeLock: opts.deps?.wakeLock ?? createWakeLock(),
      anonId: opts.deps?.anonId ?? (() => getAnonId()),
      isSupported: opts.deps?.isSupported ?? isWebRtcSupported,
      now: opts.deps?.now ?? (() => Date.now()),
      env: opts.deps?.env ?? createBrowserEnvironment(),
    };
    this.reconnector = new Reconnector({
      attempt: () => this.reconnectOnce(),
      canRetry: () => this.deps.env.isVisible() && this.deps.env.isOnline(),
      onAttempt: (n) => this.store.set({ reconnectAttempt: n }),
      onRecovered: () => {
        this.store.set({ reconnectAttempt: 0 });
        this.updateStatus();
      },
    });
    this.store = new Store<ListenerState>({ ...INITIAL_LIVEKIT_LISTENER_STATE, lang: opts.initialLang ?? 'en' });
    this.deps.wakeLock.onChange((wakeLock) => this.store.set({ wakeLock }));
    this.actions = {
      start: () => this.start(),
      setLang: (l) => this.setLang(l),
      setVolume: (v) => this.setVolume(v),
      setOriginalBackground: (on) => this.setOriginalBackground(on),
      pauseLocal: () => this.pauseLocal(),
      resumeLocal: () => this.resumeLocal(),
      flag: (r) => this.flag(r),
      leave: () => this.leave(),
    };
  }

  protected get state(): ListenerState {
    return this.store.get();
  }

  // ---------------------------------------------------------------- ciclo de vida
  async init(): Promise<void> {
    if (!this.deps.isSupported()) {
      this.store.set({ status: 'unsupported' });
      return;
    }
    this.offline = !this.deps.env.isOnline();
    this.envOff.push(
      this.deps.env.onNetwork((online) => this.onNetwork(online)),
      this.deps.env.onVisibility((visible) => this.onVisibility(visible)),
    );
    await this.loadJoinInfo();
  }

  dispose(): void {
    this.disposed = true;
    this.wantConnected = false;
    this.reconnector.stop();
    this.stopClock();
    for (const off of this.envOff) off();
    this.envOff = [];
    this.clearPoll();
    this.stopFallbackWatch();
    void this.room?.disconnect();
    this.room = null;
    this.deps.audio.dispose();
    void this.deps.wakeLock.release();
  }

  private clearPoll() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  private schedulePoll() {
    this.clearPoll();
    this.pollTimer = setTimeout(() => void this.loadJoinInfo(), SCHEDULED_POLL_MS);
  }

  protected async loadJoinInfo(): Promise<JoinInfo | null> {
    if (this.disposed) return null;
    let info: JoinInfo;
    try {
      info = await this.deps.api.joinInfo(this.opts.joinCode);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NOT_FOUND') {
        this.store.set({ status: 'not_found', error: null });
        return null;
      }
      this.store.set({ error: uiError(err) });
      this.schedulePoll();
      return null;
    }
    if (this.disposed) return null;
    this.joinInfo = info;
    const lang = info.langs.includes(this.state.lang) ? this.state.lang : (info.langs[1] ?? SOURCE_LANG);
    const patch: Partial<ListenerState> = { joinInfo: info, lang, error: null };
    if (this.room) {
      this.store.set(patch);
      return info;
    }
    switch (info.state) {
      case 'scheduled':
      case 'starting':
        this.store.set({ ...patch, status: 'scheduled' });
        this.schedulePoll();
        break;
      case 'live':
      case 'paused':
        this.clearPoll();
        this.store.set({ ...patch, status: this.state.status === 'connecting' ? 'connecting' : 'ready' });
        break;
      default:
        this.clearPoll();
        this.sessionEnded = true;
        this.store.set({ ...patch, status: 'ended' });
    }
    return info;
  }

  // ---------------------------------------------------------------- acciones
  /** Llamar dentro del gesto del usuario: lo primero (síncrono) desbloquea el audio. */
  async start(): Promise<void> {
    this.deps.audio.unlock();
    if (this.room || this.sessionEnded) return;
    this.userPaused = false;
    this.wantConnected = true;
    this.store.set({ status: 'connecting', error: null });
    const ok = await this.connect();
    if (!ok) return;
    const wakeLock = await this.deps.wakeLock.request();
    this.store.set({ wakeLock });
  }

  /** Pide token, conecta y suscribe. Devuelve false si no se pudo (estado ya actualizado). */
  protected async connect(): Promise<boolean> {
    let creds: Awaited<ReturnType<RealtimeApi['listenerToken']>>;
    try {
      creds = await this.deps.api.listenerToken(this.opts.joinCode, {
        anonId: this.deps.anonId(),
        lang: this.state.lang,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SESSION_FULL')
        this.store.set({ status: 'full', error: uiError(err) });
      else if (err instanceof ApiError && err.code === 'SESSION_NOT_LIVE') {
        this.store.set({ status: 'loading' });
        await this.loadJoinInfo();
      } else this.onConnectError(err);
      return false;
    }
    if (this.disposed) return false;
    const room = this.deps.createRoom();
    this.room = room;
    this.wireRoom(room);
    try {
      await room.connect(creds.serverUrl, creds.token, { autoSubscribe: false });
    } catch (err) {
      this.room = null;
      room.removeAllListeners();
      this.onConnectError(err);
      return false;
    }
    if (this.disposed) {
      void room.disconnect();
      return false;
    }
    await room.startAudio().catch(() => undefined);
    this.reconcileSubscriptions();
    this.startFallbackWatch();
    this.updateStatus();
    void this.runBackfill();
    this.startClock(room);
    return true;
  }

  /** Error al conectar: durante una reconexión se sigue reintentando; si no, vuelta a `ready` con el error. */
  protected onConnectError(err: unknown): void {
    if (this.reconnector.active) {
      this.store.set({ error: uiError(err) });
      return;
    }
    this.store.set({ status: 'ready', error: uiError(err) });
  }

  /** Un intento de la secuencia de reconexión: token nuevo (mismo anonId) y vuelta a la sala. */
  protected async reconnectOnce(): Promise<boolean> {
    if (this.disposed || !this.wantConnected || this.sessionEnded) return true;
    if (this.room) return true;
    const ok = await this.connect();
    return ok || this.sessionEnded || this.state.status === 'full';
  }

  // ---------------------------------------------------------------- red, pestaña y reloj (A12)
  protected onNetwork(online: boolean): void {
    this.offline = !online;
    if (online) this.reconnector.kick();
    this.updateStatus();
  }

  protected onVisibility(visible: boolean): void {
    if (!visible || !this.wantConnected || this.sessionEnded) return;
    // iOS suspende el audio (y a veces la conexión) en segundo plano: al volver, el oyente toca para seguir.
    const room = this.room;
    const stalled = !room || room.state !== ConnectionState.Connected || !room.canPlaybackAudio;
    if (stalled) this.backgrounded = true;
    this.reconnector.kick();
    this.updateStatus();
  }

  private startClock(room: Room): void {
    this.stopClock();
    const sync = async () => {
      if (this.room !== room) return;
      const sample = await measureOffset(room.localParticipant, this.deps.now);
      if (sample && this.room === room) this.captions.setOffset(sample.offsetMs);
    };
    void sync();
    this.clockTimer = setInterval(() => void sync(), CLOCK_RESYNC_MS);
  }

  private stopClock(): void {
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.clockTimer = null;
  }

  async setLang(lang: Lang): Promise<void> {
    if (this.joinInfo && !this.joinInfo.langs.includes(lang)) return;
    if (lang === this.state.lang) return;
    this.silentWhileSpeakingMs = 0;
    this.lastOwnCaptionAt = Number.NEGATIVE_INFINITY;
    this.translatedOkMs = 0;
    this.store.set({ lang, audio: { ...this.state.audio, usingOriginal: false } });
    this.refreshCaptions();
    if (this.room?.state === ConnectionState.Connected) {
      this.reconcileSubscriptions();
      void this.room.localParticipant.setAttributes({ lang }).catch(() => undefined);
      void this.runBackfill();
    }
    this.updateStatus();
  }

  setVolume(v: number): void {
    const volume = Math.max(0, Math.min(1, v));
    this.store.set({ audio: { ...this.state.audio, volume } });
    this.applyVolumes();
  }

  setOriginalBackground(on: boolean): void {
    this.store.set({ audio: { ...this.state.audio, originalBackground: on } });
    this.reconcileSubscriptions();
  }

  pauseLocal(): void {
    this.userPaused = true;
    this.deps.audio.setPaused(true);
    this.store.set({ audio: { ...this.state.audio, playing: false } });
  }

  async resumeLocal(): Promise<void> {
    this.deps.audio.unlock();
    this.userPaused = false;
    this.backgrounded = false;
    this.deps.audio.setPaused(false);
    if (!this.room && !this.sessionEnded && this.joinInfo) {
      if (this.reconnector.active) {
        this.reconnector.kick();
        this.updateStatus();
        return;
      }
      await this.start();
      return;
    }
    await this.room?.startAudio().catch(() => undefined);
    const wakeLock = await this.deps.wakeLock.request();
    this.store.set({ wakeLock });
    this.updateStatus();
  }

  flag(reason: 'not_understood' | 'wrong_name'): void {
    const lang = TargetLangSchema.safeParse(this.state.lang);
    if (!lang.success || !this.room || this.room.state !== ConnectionState.Connected) return;
    const now = this.deps.now();
    if (now - this.lastFlagAt < FLAG_MIN_INTERVAL_MS) return;
    this.lastFlagAt = now;
    const seq = this.state.current?.seq ?? this.captions.lastFinalSeq(lang.data);
    const msg: FlagEvent = { v: 1, type: 'flag', lang: lang.data, seq: Math.max(0, seq), reason };
    void this.room.localParticipant
      .publishData(new Uint8Array(encodeMessage(msg)), {
        reliable: true,
        topic: TOPIC.flag,
        destinationIdentities: ['translator'],
      })
      .catch(() => undefined);
  }

  async leave(): Promise<void> {
    this.wantConnected = false;
    this.reconnector.stop();
    this.stopClock();
    this.stopFallbackWatch();
    const room = this.room;
    this.room = null;
    await room?.disconnect();
    this.deps.audio.dispose();
    await this.deps.wakeLock.release();
    this.store.set({
      status: this.sessionEnded ? 'ended' : 'ready',
      audio: { ...this.state.audio, playing: false, usingOriginal: false },
      wakeLock: 'released',
      reconnectAttempt: 0,
    });
  }

  // ---------------------------------------------------------------- sala
  protected wireRoom(room: Room): void {
    room
      .on(RoomEvent.TrackPublished, () => this.reconcileSubscriptions())
      .on(RoomEvent.ParticipantConnected, () => this.reconcileSubscriptions())
      .on(RoomEvent.TrackSubscribed, (track, pub, p) => this.onTrackSubscribed(track, pub, p))
      .on(RoomEvent.TrackUnsubscribed, (track) => this.onTrackUnsubscribed(track))
      .on(RoomEvent.DataReceived, (payload) => {
        const msg = decodeMessage(payload);
        if (msg) this.onMessage(msg);
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => this.updateStatus())
      .on(RoomEvent.Reconnecting, () => this.onReconnecting())
      .on(RoomEvent.Reconnected, () => this.onReconnected())
      .on(RoomEvent.Disconnected, (reason) => this.onDisconnected(reason));
  }

  protected onReconnecting(): void {
    this.reconnecting = true;
    this.updateStatus();
  }

  protected onReconnected(): void {
    this.reconnecting = false;
    this.reconcileSubscriptions();
    this.updateStatus();
    void this.runBackfill();
  }

  /** Desconexión no pedida: reintentos escalonados con token nuevo (reconnect.ts). */
  protected onDisconnected(reason?: DisconnectReason): void {
    if (reason === DisconnectReason.CLIENT_INITIATED || this.room === null) return;
    this.room = null;
    this.reconnecting = false;
    this.stopFallbackWatch();
    this.stopClock();
    if (this.sessionEnded || reason === DisconnectReason.ROOM_DELETED) {
      this.sessionEnded = true;
      this.store.set({ status: 'ended', audio: { ...this.state.audio, playing: false } });
      return;
    }
    this.reconnector.start();
    this.updateStatus();
  }

  /** ¿Qué pistas quiere este oyente? Solo una traducida (la de su idioma) y, si hace falta, la voz original. */
  protected wants(pub: RemoteTrackPublication, p: RemoteParticipant): 'main' | 'orig' | null {
    const lang = this.state.lang;
    const name = pub.trackName;
    if (pub.kind !== Track.Kind.Audio) return null;
    const fromGuide = p.identity.startsWith('guide_') && name === TRACK.guideMic;
    if (lang === SOURCE_LANG) return fromGuide ? 'main' : null;
    if (p.identity === 'translator' && name === TRACK.translated(lang)) return 'main';
    const a = this.state.audio;
    if (fromGuide && (a.usingOriginal || a.originalBackground)) return 'orig';
    return null;
  }

  protected reconcileSubscriptions(): void {
    const room = this.room;
    if (!room) return;
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        const want = this.wants(pub, p) !== null;
        if (pub.isSubscribed !== want) pub.setSubscribed(want);
        else if (want && pub.track) this.onTrackSubscribed(pub.track, pub, p);
      }
    }
    this.applyVolumes();
  }

  private onTrackSubscribed(track: RemoteTrack, pub: RemoteTrackPublication, p: RemoteParticipant) {
    const channel = this.wants(pub, p);
    if (!channel || track.kind !== Track.Kind.Audio) return;
    this.deps.audio.attach(channel, track as RemoteAudioTrack);
    this.applyVolumes();
    this.store.set({ audio: { ...this.state.audio, playing: !this.userPaused } });
  }

  private onTrackUnsubscribed(track: RemoteTrack) {
    if (track.kind !== Track.Kind.Audio) return;
    track.detach();
  }

  protected applyVolumes(): void {
    const a = this.state.audio;
    const es = this.state.lang === SOURCE_LANG;
    this.deps.audio.setVolume('main', es || !a.usingOriginal ? a.volume : 0);
    this.deps.audio.setVolume(
      'orig',
      es ? 0 : a.usingOriginal ? a.volume : a.originalBackground ? a.volume * ORIGINAL_BACKGROUND_GAIN : 0,
    );
  }

  // ---------------------------------------------------------------- mensajes
  protected onMessage(msg: RealtimeMessage): void {
    if (msg.type === 'caption') {
      if (msg.lang === this.state.lang) this.lastOwnCaptionAt = this.deps.now();
      if (this.captions.apply(msg) && msg.lang === this.state.lang) this.refreshCaptions();
      return;
    }
    if (msg.type === 'status') {
      this.lastStatus = msg;
      const lang = this.state.lang;
      const langStatus = lang === SOURCE_LANG ? null : (msg.langs[lang as Exclude<Lang, 'es'>] ?? null);
      this.store.set({ session: msg, langStatus, lagMs: langStatus ? langStatus.lagMs : null });
      if (msg.state === 'ended') this.onSessionEnded();
      else this.updateStatus();
    }
  }

  protected refreshCaptions(): void {
    const lang = this.state.lang;
    this.store.set({ current: this.captions.current(lang), history: this.captions.history(lang) });
  }

  protected async runBackfill(): Promise<void> {
    const room = this.room;
    if (!room) return;
    const lang = this.state.lang;
    const got = await fetchBackfill(room.localParticipant, lang, this.captions.lastFinalSeq(lang));
    if (got.length && this.captions.applyMany(got) && lang === this.state.lang) this.refreshCaptions();
  }

  private onSessionEnded(): void {
    this.sessionEnded = true;
    this.wantConnected = false;
    this.reconnector.stop();
    this.stopClock();
    this.stopFallbackWatch();
    const room = this.room;
    this.room = null;
    void room?.disconnect();
    void this.deps.wakeLock.release();
    this.store.set({ status: 'ended', audio: { ...this.state.audio, playing: false }, wakeLock: 'released' });
  }

  // ---------------------------------------------------------------- estado derivado
  protected derivedStatus(): ListenerStatus {
    if (this.sessionEnded) return 'ended';
    if (this.wantConnected && this.offline) return 'offline';
    if (this.backgrounded) return 'backgrounded';
    if (!this.room) return this.reconnector.active ? 'reconnecting' : this.state.status;
    if (this.reconnecting) return 'reconnecting';
    if (this.room.state !== ConnectionState.Connected) return 'connecting';
    if (!this.room.canPlaybackAudio) return 'audio_blocked';
    const s = this.lastStatus;
    if (s?.state === 'paused') return 'paused';
    if (!s?.guide.micPublished) return 'waiting_guide';
    const mode = this.state.langStatus?.mode;
    if (mode === 'captions_only') return 'captions_only';
    if (mode === 'degraded') return 'degraded';
    return 'live';
  }

  protected updateStatus(): void {
    const status = this.derivedStatus();
    if (status !== this.state.status) this.store.set({ status });
  }

  // ---------------------------------------------------------------- voz original de respaldo (§6)
  private startFallbackWatch(): void {
    this.stopFallbackWatch();
    this.silentWhileSpeakingMs = 0;
    this.translatedOkMs = 0;
    this.fallbackTimer = setInterval(() => void this.fallbackTick(), FALLBACK_TICK_MS);
  }

  private stopFallbackWatch(): void {
    if (this.fallbackTimer) clearInterval(this.fallbackTimer);
    this.fallbackTimer = null;
  }

  /** Un paso del vigilante (público para los tests). */
  async fallbackTick(dtMs = FALLBACK_TICK_MS): Promise<void> {
    if (!this.room || this.state.lang === SOURCE_LANG) return;
    const a = this.state.audio;
    const degraded = this.state.langStatus?.mode === 'degraded';
    // Si llegan subtítulos de su idioma, la traducción está viva aunque no se pueda medir el sonido: en Android
    // (Chrome) `totalAudioEnergy` puede no llegar y el oyente pasaba al español a los pocos segundos (prueba 3/12).
    const captionsAlive = this.deps.now() - this.lastOwnCaptionAt < FALLBACK_AFTER_MS;
    const energy = captionsAlive || (await this.deps.audio.hasEnergy('main'));
    if (energy) {
      this.translatedOkMs += dtMs;
      this.silentWhileSpeakingMs = 0;
    } else {
      this.translatedOkMs = 0;
      if (this.lastStatus?.guide.speaking) this.silentWhileSpeakingMs += dtMs;
    }
    let usingOriginal = a.usingOriginal;
    if (degraded || this.silentWhileSpeakingMs >= FALLBACK_AFTER_MS) usingOriginal = true;
    else if (usingOriginal && this.translatedOkMs >= RECOVER_AFTER_MS) usingOriginal = false;
    if (usingOriginal !== a.usingOriginal) {
      this.store.set({ audio: { ...a, usingOriginal } });
      this.reconcileSubscriptions();
    }
  }
}

function uiError(err: unknown) {
  if (err instanceof ApiError) return { code: err.code, message: err.message };
  return { code: 'CONNECTION', message: err instanceof Error ? err.message : String(err) };
}
