// fake-guide: publica un WAV como la pista guide-mic, en tiempo real, como si fuera el guía.
// Uso:
//   pnpm fake-guide -- --url ws://localhost:7880 --token <jwt> --wav fixtures/audio/synthetic-voice-60s.wav [--loop]
//   pnpm fake-guide -- --session <id> --wav <ruta> [--loop]          (firma el token con LIVEKIT_API_KEY/SECRET: dev)
//   pnpm fake-guide -- --api http://localhost:3000 --session <id> --cookie "<cookie del guía>" --wav <ruta>
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  AudioFrame,
  AudioSource,
  dispose,
  LocalAudioTrack,
  Room,
  TrackPublishOptions,
  TrackSource,
} from '@livekit/rtc-node';
import { IDENTITY, LiveKitCredentialsSchema, roomName, TRACK } from '@radioguia/contracts';
import { AccessToken } from 'livekit-server-sdk';
import { readWav } from './wav';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    url: { type: 'string' },
    token: { type: 'string' },
    api: { type: 'string' },
    session: { type: 'string' },
    cookie: { type: 'string' },
    wav: { type: 'string', default: 'fixtures/audio/synthetic-voice-60s.wav' },
    loop: { type: 'boolean', default: false },
    identity: { type: 'string', default: IDENTITY.guide('fakeguide') },
  },
});

async function credentials(): Promise<{ url: string; token: string }> {
  if (values.url && values.token) return { url: values.url, token: values.token };
  if (!values.session)
    throw new Error('Necesito --url y --token, o --session (con --api o con LIVEKIT_API_KEY/SECRET)');
  if (values.api) {
    const res = await fetch(`${values.api.replace(/\/$/, '')}/api/v1/sessions/${values.session}/token/guide`, {
      method: 'POST',
      headers: values.cookie ? { cookie: values.cookie } : {},
    });
    if (!res.ok) throw new Error(`La API respondió ${res.status} al pedir el token del guía`);
    const c = LiveKitCredentialsSchema.parse(await res.json());
    return { url: c.serverUrl, token: c.token };
  }
  const key = process.env.LIVEKIT_API_KEY ?? 'devkey';
  const secret = process.env.LIVEKIT_API_SECRET ?? 'secret';
  const at = new AccessToken(key, secret, { identity: values.identity, ttl: '6h', attributes: { role: 'guide' } });
  at.addGrant({
    roomJoin: true,
    room: roomName(values.session),
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  return { url: process.env.LIVEKIT_URL ?? 'ws://localhost:7880', token: await at.toJwt() };
}

const wavPath = resolve(process.env.INIT_CWD ?? process.cwd(), values.wav ?? '');
const pcm = readWav(wavPath);
const { url, token } = await credentials();
const room = new Room();
await room.connect(url, token, { autoSubscribe: false, dynacast: false });
const source = new AudioSource(pcm.sampleRate, 1);
const track = LocalAudioTrack.createAudioTrack(TRACK.guideMic, source);
await room.localParticipant?.publishTrack(
  track,
  new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE, dtx: true, red: true }),
);
console.log(
  `[fake-guide] publicando ${wavPath} (${pcm.sampleRate} Hz, ${(pcm.samples.length / pcm.sampleRate).toFixed(1)} s) como ${TRACK.guideMic}`,
);

let stopping = false;
const stop = async () => {
  stopping = true;
  await room.disconnect();
  await dispose();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());

const frameSamples = pcm.sampleRate / 100; // 10 ms
const t0 = Date.now();
let sent = 0;
do {
  for (let off = 0; off + frameSamples <= pcm.samples.length && !stopping; off += frameSamples) {
    await source.captureFrame(
      new AudioFrame(pcm.samples.slice(off, off + frameSamples), pcm.sampleRate, 1, frameSamples),
    );
    sent += 1;
    const ahead = t0 + sent * 10 - Date.now(); // ritmo de tiempo real
    if (ahead > 20) await new Promise((r) => setTimeout(r, ahead - 10));
  }
} while (values.loop && !stopping);
await source.waitForPlayout?.();
await stop();
