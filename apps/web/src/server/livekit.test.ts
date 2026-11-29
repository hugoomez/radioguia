import { LiveKitCredentialsSchema, roomName } from '@radioguia/contracts';
import { TokenVerifier } from 'livekit-server-sdk';
import { describe, expect, it } from 'vitest';
import { env } from './env';
import { ensureRoom, getRoomService, listParticipants, mintToken } from './livekit';

const verifier = () => new TokenVerifier(env.livekitApiKey, env.livekitApiSecret);
const SID = 'abcdefgh1234';
const decode = async (token: string) => verifier().verify(token);

describe('mintToken', () => {
  it('guía: guide_{userId}, 6 h, solo micrófono, datos y role=guide', async () => {
    const now = new Date('2026-12-04T10:00:00Z');
    const c = await mintToken({ role: 'guide', sessionId: SID, userId: 'u1' }, { now });
    LiveKitCredentialsSchema.parse(c);
    expect(c).toMatchObject({ identity: 'guide_u1', roomName: roomName(SID), expiresAt: '2026-12-04T16:00:00.000Z' });
    const claims = await decode(c.token);
    expect(claims.sub).toBe('guide_u1');
    expect(claims.attributes).toEqual({ role: 'guide' });
    expect(claims.video).toMatchObject({
      room: roomName(SID),
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    expect(claims.video?.canPublishSources).toEqual(['microphone']);
    expect((claims.exp ?? 0) - (claims.nbf ?? claims.iat ?? 0)).toBeGreaterThanOrEqual(6 * 3600 - 5);
  });

  it('traductor: identidad translator, publica y no está oculto', async () => {
    const claims = await decode((await mintToken({ role: 'translator', sessionId: SID })).token);
    expect(claims.sub).toBe('translator');
    expect(claims.attributes).toEqual({ role: 'translator' });
    expect(claims.video).toMatchObject({ canPublish: true, canSubscribe: true, canPublishData: true, hidden: false });
    expect(claims.video?.canPublishSources).toBeUndefined();
  });

  it('oyente: no publica audio, sí datos y metadatos propios; role=listener y lang', async () => {
    const c = await mintToken({ role: 'listener', sessionId: SID, anonId: 'abcdefghijklmnop', lang: 'fr' });
    expect(c.identity).toBe('listener_abcdefghijklmnop');
    const claims = await decode(c.token);
    expect(claims.attributes).toEqual({ role: 'listener', lang: 'fr' });
    expect(claims.video).toMatchObject({
      canPublish: false,
      canSubscribe: true,
      canPublishData: true,
      canUpdateOwnMetadata: true,
    });
  });

  it('proyector: oculto, sin publicar nada', async () => {
    const c = await mintToken({ role: 'projector', sessionId: SID });
    expect(c.identity).toMatch(/^projector_[0-9a-f]{12}$/);
    const claims = await decode(c.token);
    expect(claims.attributes).toEqual({ role: 'projector' });
    expect(claims.video).toMatchObject({ canPublish: false, canPublishData: false, canSubscribe: true, hidden: true });
  });
});

// Contra LiveKit de Docker: `pnpm infra:up` y LIVEKIT_IT=1 (en CI, el job e2e).
describe.skipIf(!process.env.LIVEKIT_IT)('salas en LiveKit', () => {
  it('ensureRoom dos veces no falla y crea la sala con 150 plazas', async () => {
    const sid = `it${Date.now().toString(36)}`.padEnd(12, '0').slice(0, 12);
    await ensureRoom(sid);
    await ensureRoom(sid);
    const rooms = await getRoomService().listRooms([roomName(sid)]);
    expect(rooms).toHaveLength(1);
    expect(rooms[0]?.maxParticipants).toBe(150);
    expect(await listParticipants(sid)).toEqual([]);
    await getRoomService().deleteRoom(roomName(sid));
  });

  it('listParticipants de una sala inexistente devuelve []', async () => {
    expect(await listParticipants('nonexistent1')).toEqual([]);
  });
});
