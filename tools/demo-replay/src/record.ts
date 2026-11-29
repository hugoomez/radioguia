// Grabación de una sesión para el plan B2 (plan B §B13): entra en la sala como participante OCULTO (no cuenta como
// oyente ni sale en la lista), guarda todos los `caption`/`status` con su hora de llegada y graba las pistas
// (`es` = guide-mic; destinos = tr-{lang}) a 48 kHz mono. Termina al cumplirse `seconds` o cuando la sesión acaba.
import {
  AudioStream,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import { decodeMessage, type Lang, roomName, type TargetLang, TOPIC, TRACK } from '@radioguia/contracts';
import { AccessToken } from 'livekit-server-sdk';
import { REPLAY_SAMPLE_RATE, type RecordedChunk, type Recording } from './export';

export interface RecordOptions {
  sessionId: string;
  langs: TargetLang[];
  url: string;
  apiKey: string;
  apiSecret: string;
  /** Duración máxima (s). */
  seconds: number;
  log?: (line: string) => void;
}

const trackName = (lang: Lang) => (lang === 'es' ? TRACK.guideMic : TRACK.translated(lang));

export async function record(o: RecordOptions): Promise<Recording> {
  const log = o.log ?? ((l: string) => console.log(l));
  const langs: Lang[] = ['es', ...o.langs];
  const byTrack = new Map<string, Lang>(langs.map((l) => [trackName(l), l]));
  const at = new AccessToken(o.apiKey, o.apiSecret, {
    identity: `projector_rec${Date.now().toString(36)}`,
    ttl: '2h',
    attributes: { role: 'projector' },
  });
  at.addGrant({
    roomJoin: true,
    room: roomName(o.sessionId),
    canSubscribe: true,
    canPublish: false,
    canPublishData: false,
    hidden: true,
  });
  const room = new Room();
  const rec: Recording = { startedAt: Date.now(), endedAt: 0, langs, messages: [], audio: {} };
  let ended = false;

  room.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
    if (topic !== TOPIC.caption && topic !== TOPIC.status) return;
    const message = decodeMessage(payload);
    if (!message) return;
    rec.messages.push({ receivedAt: Date.now(), message });
    if (message.type === 'status' && message.state === 'ended') ended = true;
  });
  const subscribe = (pub: RemoteTrackPublication) => {
    if (pub.name && byTrack.has(pub.name) && !pub.subscribed) pub.setSubscribed(true);
  };
  room.on(RoomEvent.TrackPublished, (pub: RemoteTrackPublication) => subscribe(pub));
  room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, pub: RemoteTrackPublication) => {
    const lang = pub.name ? byTrack.get(pub.name) : undefined;
    if (!lang || track.kind !== TrackKind.KIND_AUDIO) return;
    const chunks: RecordedChunk[] = [];
    rec.audio[lang] = chunks;
    log(`[demo-replay] grabando ${pub.name}`);
    void (async () => {
      const reader = new AudioStream(track, {
        sampleRate: REPLAY_SAMPLE_RATE,
        numChannels: 1,
        frameSizeMs: 10,
      }).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push({ t: Date.now(), pcm: value.data.slice() });
      }
    })().catch(() => undefined);
  });

  await room.connect(o.url, await at.toJwt(), { autoSubscribe: false, dynacast: false });
  rec.startedAt = Date.now();
  for (const p of room.remoteParticipants.values()) for (const pub of p.trackPublications.values()) subscribe(pub);
  log(`[demo-replay] en la sala ${room.name} (oculto), como mucho ${o.seconds} s…`);
  const deadline = rec.startedAt + o.seconds * 1000;
  while (!ended && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  rec.endedAt = Date.now();
  await room.disconnect();
  return rec;
}
