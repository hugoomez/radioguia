// `--listen <lang>`: entra en la sala como oyente, se suscribe a tr-<lang>, imprime los subtítulos finales y vuelca
// el audio recibido a un WAV (plan B §B05: comprobar el primer sonido sin la web). El banco de retraso es B08.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  AudioStream,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import { decodeMessage, IDENTITY, roomName, type TargetLang, TOPIC, TRACK } from '@radioguia/contracts';
import { AccessToken } from 'livekit-server-sdk';
import { concatPcm, encodeWav } from './wav';

export interface ListenOptions {
  lang: TargetLang;
  session?: string | undefined;
  url?: string | undefined;
  token?: string | undefined;
  seconds: number;
  out: string;
  log?: (line: string) => void;
}

const SAMPLE_RATE = 48000;
/** −45 dBFS en amplitud RMS relativa. */
const VOICE_RMS = 10 ** (-45 / 20);

async function listenerToken(session: string, lang: TargetLang): Promise<string> {
  const at = new AccessToken(process.env.LIVEKIT_API_KEY ?? 'devkey', process.env.LIVEKIT_API_SECRET ?? 'secret', {
    identity: IDENTITY.listener(`latency${Date.now().toString(36)}`),
    ttl: '1h',
    attributes: { role: 'listener', lang },
  });
  at.addGrant({ roomJoin: true, room: roomName(session), canSubscribe: true, canPublish: false, canPublishData: true });
  return at.toJwt();
}

function describeAudio(a: { durationMs: number; speed: number; skipped: boolean } | undefined): string {
  if (!a) return '';
  return ` [${a.durationMs} ms, x${a.speed}${a.skipped ? ', saltado' : ''}]`;
}

export async function listen(o: ListenOptions): Promise<{ samples: number; voicedMs: number; captions: number }> {
  const log = o.log ?? ((l: string) => console.log(l));
  const url = o.url ?? process.env.LIVEKIT_URL ?? 'ws://localhost:7880';
  if (!o.token && !o.session) throw new Error('Necesito --session <id> (o --url y --token)');
  const token = o.token ?? (await listenerToken(o.session ?? '', o.lang));
  const room = new Room();
  const chunks: Int16Array[] = [];
  let voicedMs = 0;
  let captions = 0;

  room.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
    if (topic !== TOPIC.caption) return;
    const m = decodeMessage(payload);
    if (m?.type !== 'caption' || m.kind !== 'final' || (m.lang !== o.lang && m.lang !== 'es')) return;
    captions += 1;
    log(`[${m.lang} #${m.seq}] ${m.text}${describeAudio(m.audio)}`);
  });
  room.on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => {
    if (pub.name === TRACK.translated(o.lang)) pub.setSubscribed(true);
  });
  room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
    if (track.kind !== TrackKind.KIND_AUDIO) return;
    log(`[latency] recibiendo ${TRACK.translated(o.lang)}`);
    void (async () => {
      const reader = new AudioStream(track, { sampleRate: SAMPLE_RATE, numChannels: 1, frameSizeMs: 10 }).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const pcm = value.data.slice();
        chunks.push(pcm);
        let sum = 0;
        for (const s of pcm) sum += s * s;
        if (Math.sqrt(sum / pcm.length) / 32768 > VOICE_RMS) voicedMs += 10;
      }
    })().catch(() => undefined);
  });
  await room.connect(url, token, { autoSubscribe: false, dynacast: false });
  for (const p of room.remoteParticipants.values()) {
    for (const pub of p.trackPublications.values()) {
      if (pub.name === TRACK.translated(o.lang)) pub.setSubscribed(true);
    }
  }
  log(`[latency] en la sala ${room.name} como oyente (${o.lang}) durante ${o.seconds} s…`);
  await new Promise((r) => setTimeout(r, o.seconds * 1000));
  await room.disconnect();
  const pcm = concatPcm(chunks);
  mkdirSync(dirname(o.out), { recursive: true });
  writeFileSync(o.out, encodeWav(pcm, SAMPLE_RATE));
  const secs = (pcm.length / SAMPLE_RATE).toFixed(1);
  log(`[latency] ${o.out}: ${secs} s de audio, ${(voicedMs / 1000).toFixed(1)} s con voz, ${captions} finales`);
  return { samples: pcm.length, voicedMs, captions };
}
