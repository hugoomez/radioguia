// Utilidades de las pruebas de integración con LiveKit de Docker (LIVEKIT_IT=1).
import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  AudioStream,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import {
  type CaptionEvent,
  decodeMessage,
  IDENTITY,
  roomName,
  type StartSessionRequest,
  type StatusEvent,
  TOPIC,
} from '@radioguia/contracts';
import { AccessToken } from 'livekit-server-sdk';
import { EnergyVad } from '../../src/livekit/audio-in';

export const LIVEKIT_URL = process.env.LIVEKIT_URL ?? 'ws://localhost:7880';
const KEY = process.env.LIVEKIT_API_KEY ?? 'devkey';
const SECRET = process.env.LIVEKIT_API_SECRET ?? 'secret';
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));

export const newSessionId = () => randomBytes(6).toString('hex').slice(0, 12);

export async function token(identity: string, room: string, attributes: Record<string, string>): Promise<string> {
  const at = new AccessToken(KEY, SECRET, { identity, ttl: '10m', attributes });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true });
  return at.toJwt();
}

export async function until(cond: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`Tiempo agotado esperando: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

export async function startRequest(
  sessionId: string,
  over: Omit<Partial<StartSessionRequest>, 'limits'> & { limits?: Partial<StartSessionRequest['limits']> } = {},
): Promise<StartSessionRequest> {
  const room = roomName(sessionId);
  return {
    sessionId,
    roomName: room,
    livekit: { serverUrl: LIVEKIT_URL, token: await token(IDENTITY.translator, room, { role: 'translator' }) },
    sourceLang: 'es',
    targetLangs: ['en', 'fr'],
    glossary: [],
    tourContext: { title: 'Catedral', description: '', city: 'Oviedo' },
    voices: {},
    engine: 'mock',
    ttsProvider: 'mock',
    isDemo: true,
    callback: { baseUrl: 'http://localhost:1', token: 'cb' },
    ...over,
    limits: { maxDurationMin: 10, lazyTts: false, captionsOnly: false, ...over.limits },
  };
}

/** Publica el WAV sintético como guide-mic (tools/fake-guide, de A: se ejecuta, no se edita). */
export function fakeGuide(sessionId: string): ChildProcess {
  return spawn(process.execPath, [TSX, 'tools/fake-guide/src/main.ts', '--session', sessionId], {
    cwd: ROOT,
    env: { ...process.env, LIVEKIT_URL, LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET, INIT_CWD: ROOT },
    stdio: 'ignore',
  });
}

/** Oyente de prueba: recoge subtítulos y status, y mide los ms con voz de cada pista a la que se suscribe. */
export class TestListener {
  readonly room = new Room();
  readonly captions: CaptionEvent[] = [];
  readonly statuses: StatusEvent[] = [];
  readonly voicedMs = new Map<string, number>();
  /** Última trama por encima de −45 dBFS de cada pista (sin la histéresis del VAD), en hora de pared. */
  readonly lastLoudAt = new Map<string, number>();

  constructor(private readonly subscribeTo: readonly string[]) {
    this.room.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
      const msg = decodeMessage(payload);
      if (topic === TOPIC.caption && msg?.type === 'caption') this.captions.push(msg);
      if (topic === TOPIC.status && msg?.type === 'status') this.statuses.push(msg);
    });
    this.room.on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => {
      if (this.subscribeTo.includes(pub.name ?? '')) pub.setSubscribed(true);
    });
    this.room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, pub: RemoteTrackPublication) => {
      if (track.kind !== TrackKind.KIND_AUDIO) return;
      const name = pub.name ?? '?';
      const vad = new EnergyVad();
      this.voicedMs.set(name, 0);
      void (async () => {
        const reader = new AudioStream(track, { sampleRate: 16000, numChannels: 1, frameSizeMs: 40 }).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (vad.push(value.data, 40)) this.voicedMs.set(name, (this.voicedMs.get(name) ?? 0) + 40);
          if (EnergyVad.dbfs(value.data) > -45) this.lastLoudAt.set(name, Date.now());
        }
      })().catch(() => undefined);
    });
  }

  async join(sessionId: string, identity: string, attributes: Record<string, string>): Promise<void> {
    await this.room.connect(LIVEKIT_URL, await token(identity, roomName(sessionId), attributes), {
      autoSubscribe: false,
      dynacast: false,
    });
    for (const p of this.room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (this.subscribeTo.includes(pub.name ?? '')) pub.setSubscribed(true);
      }
    }
  }

  voiced(track: string): number {
    return this.voicedMs.get(track) ?? 0;
  }

  async leave(): Promise<void> {
    await this.room.disconnect().catch(() => undefined);
  }
}
