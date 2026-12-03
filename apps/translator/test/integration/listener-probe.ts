// Oyente en un proceso aparte (para stall.test.ts): imprime la hora de cada trama de 40 ms con sonido de la pista
// pedida, con su propio reloj, para que una parada del worker no se confunda con una del oyente.
import {
  AudioStream,
  type RemoteTrack,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node';
import { roomName } from '@radioguia/contracts';
import { EnergyVad } from '../../src/livekit/audio-in';
import { LIVEKIT_URL, token } from './helpers';

const [sessionId, trackName, identity] = process.argv.slice(2) as [string, string, string];
const room = new Room();
const sub = (pub: RemoteTrackPublication) => {
  if (pub.name === trackName) pub.setSubscribed(true);
};
room.on(RoomEvent.TrackPublished, sub);
room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
  if (track.kind !== TrackKind.KIND_AUDIO) return;
  void (async () => {
    const reader = new AudioStream(track, { sampleRate: 16000, numChannels: 1, frameSizeMs: 40 }).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (EnergyVad.dbfs(value.data) > -45) process.stdout.write(`${Date.now()}\n`);
    }
  })();
});
await room.connect(LIVEKIT_URL, await token(identity, roomName(sessionId), { role: 'listener', lang: 'en' }), {
  autoSubscribe: false,
  dynacast: false,
});
for (const p of room.remoteParticipants.values()) for (const pub of p.trackPublications.values()) sub(pub);
process.stdin.resume();
process.stdin.on('end', () => void room.disconnect().then(() => process.exit(0)));
