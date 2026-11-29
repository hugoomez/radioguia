// Dobles de prueba del driver LiveKit: Room, participantes y publicaciones mínimos, API y audio.
import { EventEmitter } from 'node:events';
import {
  ApiError,
  type CaptionEvent,
  type JoinInfo,
  type LangStatus,
  type LiveKitCredentials,
  type SessionStarted,
  type SessionSummary,
  type StatusEvent,
  type TargetLang,
} from '@radioguia/contracts';
import { DisconnectReason, type RemoteAudioTrack, RoomEvent } from 'livekit-client';
import type { AudioChannel, AudioSink } from '../src/livekit/audio';
import type { RealtimeApi } from '../src/livekit/rest';
import type { WakeLockPort } from '../src/livekit/wake-lock';

export const SID = 'oviedo000001';

export class FakePublication {
  isSubscribed = false;
  readonly kind = 'audio';
  readonly track: { kind: 'audio'; name: string; detach: () => void; setVolume: (v: number) => void };
  subscribeCalls: boolean[] = [];
  constructor(
    readonly trackName: string,
    readonly participant: FakeParticipant,
  ) {
    this.track = { kind: 'audio', name: trackName, detach: () => {}, setVolume: () => {} };
  }
  setSubscribed(v: boolean) {
    this.subscribeCalls.push(v);
    this.isSubscribed = v;
    if (v) this.participant.room?.emit(RoomEvent.TrackSubscribed, this.track, this, this.participant);
    else this.participant.room?.emit(RoomEvent.TrackUnsubscribed, this.track, this, this.participant);
  }
}

export class FakeParticipant {
  readonly trackPublications = new Map<string, FakePublication>();
  room: FakeRoom | null = null;
  constructor(readonly identity: string) {}
  publish(name: string) {
    const pub = new FakePublication(name, this);
    this.trackPublications.set(name, pub);
    this.room?.emit(RoomEvent.TrackPublished, pub, this);
    return pub;
  }
}

export class FakeRoom extends EventEmitter {
  state = 'disconnected';
  canPlaybackAudio = true;
  readonly remoteParticipants = new Map<string, FakeParticipant>();
  connectCalls: { url: string; token: string; opts: unknown }[] = [];
  startAudioCalls = 0;
  disconnectCalls = 0;
  failConnect: Error | null = null;
  rpcResponse: ((method: string, payload: string) => string) | null = null;
  readonly localParticipant = {
    attributes: [] as Record<string, string>[],
    published: [] as { data: Uint8Array; opts: unknown }[],
    rpcs: [] as { method: string; payload: string }[],
    tracks: [] as { track: unknown; opts: unknown }[],
    publishTrack: async (track: unknown, opts: unknown) => {
      this.localParticipant.tracks.push({ track, opts });
      return {};
    },
    setAttributes: async (a: Record<string, string>) => {
      this.localParticipant.attributes.push(a);
    },
    publishData: async (data: Uint8Array, opts: unknown) => {
      this.localParticipant.published.push({ data, opts });
    },
    performRpc: async (p: { method: string; payload: string }) => {
      this.localParticipant.rpcs.push(p);
      if (!this.rpcResponse) throw new Error('sin rpc');
      return this.rpcResponse(p.method, p.payload);
    },
  };

  async connect(url: string, token: string, opts: unknown) {
    this.connectCalls.push({ url, token, opts });
    if (this.failConnect) throw this.failConnect;
    this.state = 'connected';
  }
  async startAudio() {
    this.startAudioCalls += 1;
    this.canPlaybackAudio = true;
  }
  async disconnect() {
    this.disconnectCalls += 1;
    this.state = 'disconnected';
    this.emit(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED);
  }
  addParticipant(identity: string, tracks: string[] = []) {
    const p = new FakeParticipant(identity);
    p.room = this;
    this.remoteParticipants.set(identity, p);
    this.emit(RoomEvent.ParticipantConnected, p);
    for (const t of tracks) p.publish(t);
    return p;
  }
  pub(identity: string, track: string) {
    return this.remoteParticipants.get(identity)?.trackPublications.get(track);
  }
  sendData(msg: unknown) {
    this.emit(RoomEvent.DataReceived, new TextEncoder().encode(JSON.stringify(msg)));
  }
}

export class FakeAudio implements AudioSink {
  unlocks = 0;
  attached: Partial<Record<AudioChannel, string>> = {};
  volumes: Record<AudioChannel, number> = { main: 0, orig: 0 };
  energy: Record<AudioChannel, boolean> = { main: false, orig: false };
  paused = false;
  unlock() {
    this.unlocks += 1;
  }
  attach(c: AudioChannel, track: RemoteAudioTrack) {
    this.attached[c] = (track as unknown as { name?: string }).name;
  }
  detach(c: AudioChannel) {
    delete this.attached[c];
  }
  setVolume(c: AudioChannel, v: number) {
    this.volumes[c] = v;
  }
  async hasEnergy(c: AudioChannel) {
    return this.energy[c];
  }
  setPaused(p: boolean) {
    this.paused = p;
  }
  dispose() {
    this.attached = {};
  }
}

export class FakeWakeLock implements WakeLockPort {
  requests = 0;
  async request() {
    this.requests += 1;
    return 'active' as const;
  }
  async release() {}
  onChange() {}
}

export function joinInfo(state: JoinInfo['state'] = 'live'): JoinInfo {
  return {
    sessionId: SID,
    joinCode: 'OVIEDO',
    state,
    tour: { title: 'Catedral', city: 'Oviedo', guideName: 'Lucía' },
    langs: ['es', 'en', 'fr', 'de'],
    tipUrl: null,
    reviewUrl: null,
  };
}

export function creds(identity = 'listener_abcdefghijklmnop'): LiveKitCredentials {
  return {
    serverUrl: 'ws://localhost:7880',
    token: 'tok',
    roomName: `rg_${SID}`,
    identity,
    expiresAt: '2026-12-04T14:00:00.000Z',
  };
}

export class FakeApi implements RealtimeApi {
  info: JoinInfo | ApiError = joinInfo();
  tokenError: ApiError | null = null;
  joinCalls = 0;
  tokenCalls: { code: string; anonId: string; lang: string }[] = [];
  async joinInfo() {
    this.joinCalls += 1;
    if (this.info instanceof ApiError) throw this.info;
    return this.info;
  }
  async listenerToken(code: string, input: { anonId: string; lang: string }) {
    this.tokenCalls.push({ code, ...input });
    if (this.tokenError) throw this.tokenError;
    return creds();
  }
  async startSession(): Promise<SessionStarted> {
    throw new Error('no');
  }
  async guideToken(): Promise<LiveKitCredentials> {
    throw new Error('no');
  }
  async endSession() {}
  async projectorToken(): Promise<LiveKitCredentials> {
    throw new Error('no');
  }
  async projectorInfo(): Promise<JoinInfo> {
    if (this.info instanceof ApiError) throw this.info;
    return this.info;
  }
  async sessionSummary(): Promise<SessionSummary> {
    throw new Error('no');
  }
}

const langStatus = (mode: LangStatus['mode'] = 'normal'): LangStatus => ({
  listeners: 1,
  ttsActive: true,
  mode,
  lagMs: 1800,
  lagP50Ms: 1700,
  lagP95Ms: 2400,
  queueMs: 0,
  speed: 1,
  speaking: false,
});

export function status(
  over: Partial<StatusEvent> = {},
  modes: Partial<Record<TargetLang, LangStatus['mode']>> = {},
): StatusEvent {
  return {
    v: 1,
    type: 'status',
    sessionId: SID,
    atMs: 1_000,
    state: 'live',
    guide: { connected: true, micPublished: true, speaking: false },
    sourceListeners: 1,
    langs: { en: langStatus(modes.en), fr: langStatus(modes.fr), de: langStatus(modes.de) },
    alert: 'none',
    elapsedSec: 10,
    speakingSec: 5,
    costUsd: 0.01,
    flagsTotal: 0,
    ...over,
  };
}

export function caption(
  lang: CaptionEvent['lang'],
  seq: number,
  kind: 'partial' | 'final',
  text: string,
): CaptionEvent {
  return { v: 1, type: 'caption', sessionId: SID, lang, seq, kind, text, emittedAtMs: 10_000 + seq };
}

export const flush = () => new Promise((r) => setTimeout(r, 0));
