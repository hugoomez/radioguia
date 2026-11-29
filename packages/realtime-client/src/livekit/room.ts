// Fábrica de Room con las opciones comunes a guía, oyente y proyector.
import { Room, type RoomOptions } from 'livekit-client';

export const ROOM_OPTIONS: Partial<RoomOptions> = {
  // Solo audio: sin simulcast ni adaptación de vídeo.
  adaptiveStream: false,
  dynacast: false,
  disconnectOnPageLeave: true,
  stopLocalTrackOnUnpublish: true,
};

export type RoomFactory = () => Room;
export const createRoom = (overrides: Partial<RoomOptions> = {}): Room => new Room({ ...ROOM_OPTIONS, ...overrides });
