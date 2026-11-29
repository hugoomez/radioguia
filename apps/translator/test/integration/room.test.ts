// Integración con LiveKit de Docker (plan B §B02): fake-guide publica synthetic-voice-60s.wav, el worker (motores
// mock) publica tr-en con audio y `caption` válidos, y un bot oyente con lang=fr hace subir listeners.fr a 1.
// Necesita `pnpm infra:up`. Se ejecuta con `pnpm --filter @radioguia/translator test:integration` (LIVEKIT_IT=1).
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
  TRACK,
} from '@radioguia/contracts';
import { AccessToken } from 'livekit-server-sdk';
import { afterAll, describe, expect, it } from 'vitest';
import { createWorker, loadConfig, type Worker } from '../../src/index';
import { EnergyVad } from '../../src/livekit/audio-in';

const LIVEKIT_URL = process.env.LIVEKIT_URL ?? 'ws://localhost:7880';
const KEY = process.env.LIVEKIT_API_KEY ?? 'devkey';
const SECRET = process.env.LIVEKIT_API_SECRET ?? 'secret';
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));
const WORKER_SECRET = 'integration-secret-0123456789';

async function token(identity: string, room: string, attributes: Record<string, string>): Promise<string> {
  const at = new AccessToken(KEY, SECRET, { identity, ttl: '10m', attributes });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true });
  return at.toJwt();
}

async function until(cond: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`Tiempo agotado esperando: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe.skipIf(!process.env.LIVEKIT_IT)('worker en una sala LiveKit real (motores mock)', () => {
  const sessionId = randomBytes(6).toString('hex').slice(0, 12);
  const room = roomName(sessionId);
  let worker: Worker | null = null;
  let guide: ChildProcess | null = null;
  const listener = new Room();

  afterAll(async () => {
    guide?.kill();
    await listener.disconnect().catch(() => undefined);
    await worker?.manager.shutdown('admin');
    await worker?.app.close();
  });

  it('publica tr-en con voz, subtítulos válidos y cuenta al oyente francés', { timeout: 60_000 }, async () => {
    const config = loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: WORKER_SECRET, LOG_LEVEL: 'warn' });
    worker = createWorker({
      config,
      createCallback: () => ({ metrics: async () => true, summary: async () => true }),
    });

    // 1. Oyente francés: escucha datos y se suscribe a tr-en (para comprobar el audio).
    const captions: CaptionEvent[] = [];
    const statuses: StatusEvent[] = [];
    const vad = new EnergyVad();
    let voicedMs = 0;
    listener.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
      const msg = decodeMessage(payload);
      if (topic === TOPIC.caption && msg?.type === 'caption') captions.push(msg);
      if (topic === TOPIC.status && msg?.type === 'status') statuses.push(msg);
    });
    listener.on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => {
      if (pub.name === TRACK.translated('en')) pub.setSubscribed(true);
    });
    listener.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind !== TrackKind.KIND_AUDIO) return;
      void (async () => {
        const reader = new AudioStream(track, { sampleRate: 16000, numChannels: 1, frameSizeMs: 40 }).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (vad.push(value.data, 40)) voicedMs += 40;
        }
      })().catch(() => undefined);
    });
    await listener.connect(
      LIVEKIT_URL,
      await token(IDENTITY.listener('itbot0000000001'), room, { role: 'listener', lang: 'fr' }),
      { autoSubscribe: false, dynacast: false },
    );

    // 2. El worker entra en la sala.
    const req: StartSessionRequest = {
      sessionId,
      roomName: room,
      livekit: {
        serverUrl: LIVEKIT_URL,
        token: await token(IDENTITY.translator, room, { role: 'translator' }),
      },
      sourceLang: 'es',
      targetLangs: ['en', 'fr'],
      glossary: [],
      tourContext: { title: 'Catedral', description: '', city: 'Oviedo' },
      voices: {},
      engine: 'mock',
      ttsProvider: 'mock',
      limits: { maxDurationMin: 10, lazyTts: false, captionsOnly: false },
      isDemo: true,
      callback: { baseUrl: 'http://localhost:1', token: 'cb' },
    };
    const res = await worker.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sessionId}/start`,
      headers: { authorization: `Bearer ${WORKER_SECRET}` },
      payload: req,
    });
    expect(res.statusCode).toBe(202);
    await until(() => worker?.manager.get(sessionId)?.state === 'live', 10_000, 'sesión live');

    // 3. listeners.fr sube a 1 en status (antes de que hable el guía).
    await until(() => statuses.some((s) => s.langs.fr?.listeners === 1), 5_000, 'status con listeners.fr = 1');

    // 4. El guía falso publica el WAV sintético.
    guide = spawn(process.execPath, [TSX, 'tools/fake-guide/src/main.ts', '--session', sessionId], {
      cwd: ROOT,
      env: { ...process.env, LIVEKIT_URL, LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET, INIT_CWD: ROOT },
      stdio: 'ignore',
    });

    // 5. Primer final en inglés con audio, y voz que llega de verdad por tr-en.
    await until(
      () => captions.some((c) => c.lang === 'en' && c.kind === 'final' && c.audio && !c.audio.skipped),
      25_000,
      'caption final en inglés con audio',
    );
    await until(() => voicedMs >= 1000, 15_000, '≥ 1 s de voz en tr-en');

    const enFinal = captions.find((c) => c.lang === 'en' && c.kind === 'final');
    expect(enFinal?.text).toContain('Welcome');
    expect(enFinal?.srcEndMs).toBeGreaterThan(enFinal?.srcStartMs ?? Infinity);
    expect(enFinal?.audio?.durationMs).toBeGreaterThan(1000);
    expect(captions.some((c) => c.lang === 'es' && c.kind === 'final' && c.text.startsWith('Bienvenidos'))).toBe(true);
    expect(captions.some((c) => c.lang === 'en' && c.kind === 'partial')).toBe(true);
    // Todos los subtítulos que llegan validan (decodeMessage descarta lo que no valida).
    expect(captions.every((c) => c.sessionId === sessionId)).toBe(true);
    const last = statuses.at(-1);
    expect(last?.guide.connected).toBe(true);
    expect(last?.guide.micPublished).toBe(true);
    expect(last?.langs.fr?.listeners).toBe(1);
    // B09: el contador de coste avanza en directo (flujos abiertos + voz generada).
    expect(last?.costUsd).toBeGreaterThan(0);
  });
});
