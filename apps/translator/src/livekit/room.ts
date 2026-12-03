// Conexión a la sala como `translator`. Sin autosuscripción: solo nos suscribimos a guide-mic (audio-in.ts).

import { type Participant, Room } from '@livekit/rtc-node';
import { PARTICIPANT_ATTR, type StartSessionRequest } from '@radioguia/contracts';

export async function joinRoom(livekit: StartSessionRequest['livekit']): Promise<Room> {
  const room = new Room();
  await room.connect(livekit.serverUrl, livekit.token, { autoSubscribe: false, dynacast: false });
  // El token ya lleva role=translator (BRIEFING §6.2); se repite por si un token de desarrollo no lo trae.
  if (room.localParticipant?.attributes[PARTICIPANT_ATTR.role] !== 'translator') {
    await room.localParticipant?.setAttributes({ [PARTICIPANT_ATTR.role]: 'translator' }).catch(() => undefined);
  }
  return room;
}

export async function leaveRoom(room: Room): Promise<void> {
  await room.disconnect().catch(() => undefined);
}

/**
 * Solo por la identidad, que firma la web en el token. Los atributos no: un oyente puede cambiarse los suyos
 * (`canUpdateOwnMetadata`) y hacerse pasar por guía para pausar la traducción de todos.
 */
export function isGuide(p: Participant): boolean {
  return p.identity.startsWith('guide_');
}

export function isListener(p: Participant): boolean {
  return p.identity.startsWith('listener_');
}
