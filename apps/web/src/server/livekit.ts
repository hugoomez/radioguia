// Tokens por rol, salas y participantes de LiveKit (plan A04, BRIEFING §6.2 "Tokens de LiveKit").
import { randomBytes } from 'node:crypto';
import { IDENTITY, type Lang, LIMITS, type LiveKitCredentials, PARTICIPANT_ATTR, roomName } from '@radioguia/contracts';
import { AccessToken, type ParticipantInfo, RoomServiceClient, TrackSource, type VideoGrant } from 'livekit-server-sdk';
import { env } from './env';

export type Role = 'guide' | 'translator' | 'listener' | 'projector';

export const TOKEN_TTL_SEC: Record<Role, number> = {
  guide: 6 * 3600,
  translator: 6 * 3600,
  listener: 4 * 3600,
  projector: 4 * 3600,
};

export type MintInput =
  | { role: 'guide'; sessionId: string; userId: string }
  | { role: 'translator'; sessionId: string }
  | { role: 'listener'; sessionId: string; anonId: string; lang: Lang }
  | { role: 'projector'; sessionId: string; nonce?: string };

function identityFor(input: MintInput): string {
  switch (input.role) {
    case 'guide':
      return IDENTITY.guide(input.userId);
    case 'translator':
      return IDENTITY.translator;
    case 'listener':
      return IDENTITY.listener(input.anonId);
    case 'projector':
      return IDENTITY.projector(input.nonce ?? randomBytes(6).toString('hex'));
  }
}

/** Grants exactamente como la tabla de §6.2. */
export function grantsFor(role: Role, room: string): VideoGrant {
  const base = { room, roomJoin: true, canSubscribe: true };
  switch (role) {
    case 'guide':
      return { ...base, canPublish: true, canPublishSources: [TrackSource.MICROPHONE], canPublishData: true };
    case 'translator':
      return { ...base, canPublish: true, canPublishData: true, hidden: false };
    case 'listener':
      return { ...base, canPublish: false, canPublishData: true, canUpdateOwnMetadata: true };
    case 'projector':
      return { ...base, canPublish: false, canPublishData: false, hidden: true };
  }
}

export function attributesFor(input: MintInput): Record<string, string> {
  const attrs: Record<string, string> = { [PARTICIPANT_ATTR.role]: input.role };
  if (input.role === 'listener') attrs[PARTICIPANT_ATTR.lang] = input.lang;
  return attrs;
}

export interface MintOptions {
  /** URL que va en las credenciales. Por defecto la pública (navegadores); el worker usa la interna. */
  serverUrl?: string;
  now?: Date;
}

export async function mintToken(input: MintInput, options: MintOptions = {}): Promise<LiveKitCredentials> {
  const room = roomName(input.sessionId);
  const identity = identityFor(input);
  const ttl = TOKEN_TTL_SEC[input.role];
  const at = new AccessToken(env.livekitApiKey, env.livekitApiSecret, {
    identity,
    ttl,
    attributes: attributesFor(input),
  });
  at.addGrant(grantsFor(input.role, room));
  const token = await at.toJwt();
  const now = options.now ?? new Date();
  return {
    serverUrl: toHttpCompatibleWs(options.serverUrl ?? env.livekitPublicUrl),
    token,
    roomName: room,
    identity,
    expiresAt: new Date(now.getTime() + ttl * 1000).toISOString(),
  };
}

/** `LiveKitCredentialsSchema.serverUrl` es `z.url()`: ws:// y wss:// lo cumplen; se normaliza la barra final. */
function toHttpCompatibleWs(url: string): string {
  return url.replace(/\/$/, '');
}

/** URL HTTP(S) de la API de LiveKit a partir de la ws(s)://. */
export function livekitHttpUrl(url = env.livekitUrl): string {
  return url.replace(/^ws(s?):\/\//, 'http$1://');
}

let roomService: { key: string; client: RoomServiceClient } | null = null;
export function getRoomService(): RoomServiceClient {
  const key = `${env.livekitUrl}|${env.livekitApiKey}`;
  if (roomService?.key !== key) {
    roomService = {
      key,
      client: new RoomServiceClient(livekitHttpUrl(), env.livekitApiKey, env.livekitApiSecret),
    };
  }
  return roomService.client;
}

/** Crea la sala de la sesión; idempotente (createRoom devuelve la existente si ya está). */
export async function ensureRoom(sessionId: string): Promise<void> {
  await getRoomService().createRoom({
    name: roomName(sessionId),
    maxParticipants: LIMITS.maxParticipantsPerRoom,
    emptyTimeout: 600,
  });
}

/** Participantes de la sala; [] si la sala aún no existe. */
export async function listParticipants(sessionId: string): Promise<ParticipantInfo[]> {
  try {
    return await getRoomService().listParticipants(roomName(sessionId));
  } catch (err) {
    if (isNotFound(err)) return [];
    throw err;
  }
}

/** Oyentes conectados (para `SESSION_FULL`). */
export async function countListeners(sessionId: string): Promise<number> {
  const ps = await listParticipants(sessionId);
  return ps.filter((p) => p.identity.startsWith('listener_') || p.attributes?.[PARTICIPANT_ATTR.role] === 'listener')
    .length;
}

function isNotFound(err: unknown): boolean {
  const e = err as { status?: number; code?: string; message?: string };
  return e?.status === 404 || e?.code === 'not_found' || /not.?found|does not exist/i.test(e?.message ?? '');
}
