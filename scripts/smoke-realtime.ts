// pnpm smoke:realtime — prueba de humo de punta a punta sin la web:
// LiveKit local (Docker) + mock-translator + un oyente rtc-node en inglés.
// Éxito (exit 0): en ≤ 10 s el oyente recibe ≥ 1 subtítulo final en inglés y tramas de audio con señal en tr-en.
import { type ChildProcess, execSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { AudioStream, dispose, type RemoteTrack, Room, RoomEvent } from '@livekit/rtc-node';
import { decodeMessage, IDENTITY, roomName, type StartSessionRequest, TOPIC, TRACK } from '@radioguia/contracts';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

const LIVEKIT_URL = process.env.LIVEKIT_URL ?? 'ws://localhost:7880';
const KEY = process.env.LIVEKIT_API_KEY ?? 'devkey';
const SECRET = process.env.LIVEKIT_API_SECRET ?? 'secret';
const WORKER_URL = (process.env.WORKER_URL ?? 'http://localhost:8787').replace(/\/$/, '');
const WORKER_SECRET = process.env.WORKER_SHARED_SECRET || 'dev-worker-secret-not-real';
const DEADLINE_MS = Number(process.env.SMOKE_DEADLINE_MS ?? 10_000);
const httpUrl = LIVEKIT_URL.replace(/^ws/, 'http');

const log = (msg: string) => console.log(`[smoke] ${msg}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const up = async (url: string) => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
};
async function waitFor(what: string, check: () => Promise<boolean>, timeoutMs: number) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await check()) return;
    await sleep(500);
  }
  throw new Error(`${what} no responde tras ${timeoutMs / 1000} s`);
}

async function token(
  identity: string,
  room: string,
  grants: Record<string, boolean>,
  attributes: Record<string, string>,
) {
  const at = new AccessToken(KEY, SECRET, { identity, ttl: '1h', attributes });
  at.addGrant({ roomJoin: true, room, ...grants });
  return at.toJwt();
}

let worker: ChildProcess | null = null;
let exitCode = 1;
const listener = new Room();

try {
  if (!(await up(httpUrl))) {
    log('LiveKit no responde: levantando infra/docker-compose.yml (servicio livekit)…');
    execSync('docker compose -f infra/docker-compose.yml up -d --wait livekit', { stdio: 'inherit' });
    await waitFor('LiveKit', () => up(httpUrl), 30_000);
  }
  log(`LiveKit OK en ${LIVEKIT_URL}`);

  if (!(await up(`${WORKER_URL}/healthz`))) {
    log('mock-translator no responde: arrancándolo…');
    worker = spawn('pnpm --filter @radioguia/mock-translator start', {
      env: { ...process.env, WORKER_SHARED_SECRET: WORKER_SECRET, PORT: new URL(WORKER_URL).port || '8787' },
      stdio: ['ignore', 'ignore', 'inherit'],
      shell: true,
    });
    await waitFor('mock-translator', () => up(`${WORKER_URL}/healthz`), 60_000);
  }
  log(`worker OK en ${WORKER_URL}`);

  const sessionId = Array.from(randomBytes(12), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const room = roomName(sessionId);
  await new RoomServiceClient(httpUrl, KEY, SECRET).createRoom({ name: room, maxParticipants: 150, emptyTimeout: 600 });
  log(`sala ${room} creada`);

  const start: StartSessionRequest = {
    sessionId,
    roomName: room,
    livekit: {
      serverUrl: LIVEKIT_URL,
      token: await token(
        IDENTITY.translator,
        room,
        { canPublish: true, canSubscribe: true, canPublishData: true },
        { role: 'translator' },
      ),
    },
    sourceLang: 'es',
    targetLangs: ['en', 'fr', 'de'],
    glossary: [],
    tourContext: { title: 'Visita a la Catedral de Oviedo', description: '', city: 'Oviedo' },
    voices: {},
    engine: 'mock',
    ttsProvider: 'mock',
    limits: { maxDurationMin: 60, lazyTts: false, captionsOnly: false },
    isDemo: true,
    callback: { baseUrl: 'http://localhost:9', token: 'smoke' },
  };
  const res = await fetch(`${WORKER_URL}/v1/sessions/${sessionId}/start`, {
    method: 'POST',
    headers: { authorization: `Bearer ${WORKER_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify(start),
  });
  if (res.status !== 202) throw new Error(`start respondió ${res.status}: ${await res.text()}`);
  log('start → 202');

  let finalEn: string | null = null;
  let audioFrames = 0;
  let loudFrames = 0;
  const subscribe = (pub: { name?: string; setSubscribed: (b: boolean) => void }) => {
    if (pub.name === TRACK.translated('en')) pub.setSubscribed(true);
  };
  listener.on(RoomEvent.TrackPublished, (pub) => subscribe(pub));
  listener.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
    const msg = decodeMessage(payload);
    if (topic === TOPIC.caption && msg?.type === 'caption' && msg.lang === 'en' && msg.kind === 'final')
      finalEn ??= msg.text;
  });
  listener.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
    void (async () => {
      const reader = new AudioStream(track, 48000, 1).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done || !value) break;
        audioFrames += 1;
        if (value.data.some((s) => Math.abs(s) > 500)) loudFrames += 1;
      }
    })().catch(() => undefined);
  });

  const t0 = Date.now();
  await listener.connect(
    LIVEKIT_URL,
    await token(
      IDENTITY.listener(sessionId.padEnd(16, '0')),
      room,
      { canPublish: false, canSubscribe: true, canPublishData: true },
      { role: 'listener', lang: 'en' },
    ),
    { autoSubscribe: false, dynacast: false },
  );
  for (const p of listener.remoteParticipants.values()) for (const pub of p.trackPublications.values()) subscribe(pub);
  log('oyente conectado (lang=en), esperando subtítulo y audio…');

  while (Date.now() - t0 < DEADLINE_MS && !(finalEn && loudFrames > 0)) await sleep(200);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  log(`subtítulo final en inglés: ${finalEn ? `"${finalEn}"` : 'NINGUNO'}`);
  log(`tramas de audio en tr-en: ${audioFrames} (con señal: ${loudFrames})`);
  if (finalEn && loudFrames > 0) {
    log(`OK en ${secs} s`);
    exitCode = 0;
  } else {
    log(`FALLO: no llegó todo en ${DEADLINE_MS / 1000} s`);
  }

  await fetch(`${WORKER_URL}/v1/sessions/${sessionId}/stop`, {
    method: 'POST',
    headers: { authorization: `Bearer ${WORKER_SECRET}`, 'content-type': 'application/json' },
    body: JSON.stringify({ reason: 'admin' }),
  }).catch(() => undefined);
} catch (e) {
  console.error('[smoke] error:', e instanceof Error ? e.message : e);
} finally {
  await listener.disconnect().catch(() => undefined);
  if (worker?.pid) {
    if (process.platform === 'win32') execSync(`taskkill /pid ${worker.pid} /T /F`, { stdio: 'ignore' });
    else worker.kill('SIGTERM');
  }
  await dispose();
  process.exit(exitCode);
}
