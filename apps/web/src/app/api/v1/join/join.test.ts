import {
  ApiErrorSchema,
  JoinInfoSchema,
  LiveKitCredentialsSchema,
  SessionCreatedSchema,
  TourSchema,
} from '@radioguia/contracts';
import { broadcastSession, feedback } from '@radioguia/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POST as postFeedback } from '@/app/api/v1/sessions/[sessionId]/feedback/route';
import { POST as projector } from '@/app/api/v1/sessions/[sessionId]/projector-token/route';
import { POST as createSession } from '@/app/api/v1/tours/[tourId]/sessions/route';
import { POST as createTour } from '@/app/api/v1/tours/route';
import { getDb } from '@/server/db';
import { feedbackLimiter, tokenLimiter } from '@/server/rate-limit';
import { signUpGuide } from '@/server/testing/guides';
import { createTestDb, ctx, HAS_DB, req, type TestDb } from '@/server/testing/test-db';
import { GET as info } from './[code]/route';
import { POST as token } from './[code]/token/route';

const errorCode = async (res: Response) => ApiErrorSchema.parse(await res.json()).error.code;
const anonId = 'abcdefghijklmnop';
const ip = (n: number) => ({ 'x-forwarded-for': `10.0.0.${n}, 172.16.0.1` });

describe.skipIf(!HAS_DB)('API pública: join, tokens y feedback', () => {
  let tdb: TestDb;
  let cookie: string;
  let tourId: string;

  beforeAll(async () => {
    tdb = await createTestDb();
    cookie = (await signUpGuide('Lucía')).cookie;
    const res = await createTour(
      req('/api/v1/tours', { method: 'POST', cookie, body: { title: 'Catedral', targetLangs: ['en', 'fr'] } }),
    );
    tourId = TourSchema.parse(await res.json()).id;
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });
  beforeEach(() => {
    tokenLimiter.reset();
    feedbackLimiter.reset();
  });

  async function newSession() {
    const res = await createSession(
      req(`/api/v1/tours/${tourId}/sessions`, { method: 'POST', cookie, body: {} }),
      ctx({ tourId }),
    );
    return SessionCreatedSchema.parse(await res.json());
  }
  const setState = (id: string, state: 'live' | 'ended', endedAt?: Date) =>
    getDb().update(broadcastSession).set({ state, endedAt }).where(eq(broadcastSession.id, id));

  it('GET /join/:code funciona en minúsculas y devuelve es + idiomas destino', async () => {
    const s = await newSession();
    const res = await info(req(`/api/v1/join/${s.joinCode.toLowerCase()}`), ctx({ code: s.joinCode.toLowerCase() }));
    expect(res.status).toBe(200);
    const j = JoinInfoSchema.parse(await res.json());
    expect(j).toMatchObject({ sessionId: s.sessionId, state: 'scheduled', langs: ['es', 'en', 'fr'] });
    expect(j.tour).toEqual({ title: 'Catedral', city: 'Oviedo', guideName: 'Lucía' });
    expect(JSON.stringify(j)).not.toContain('projector');
  });

  it('código inexistente → 404; terminada hace poco → ended; hace más de 2 h → 404', async () => {
    const missing = await info(req('/api/v1/join/ZZZZZZ'), ctx({ code: 'ZZZZZZ' }));
    expect(missing.status).toBe(404);
    const s = await newSession();
    await setState(s.sessionId, 'ended', new Date());
    const recent = JoinInfoSchema.parse(
      await (await info(req(`/api/v1/join/${s.joinCode}`), ctx({ code: s.joinCode }))).json(),
    );
    expect(recent.state).toBe('ended');
    await setState(s.sessionId, 'ended', new Date(Date.now() - 3 * 3600 * 1000));
    expect((await info(req(`/api/v1/join/${s.joinCode}`), ctx({ code: s.joinCode }))).status).toBe(404);
  });

  it('token en sesión scheduled → 409 SESSION_NOT_LIVE; la 11.ª petición por minuto → 429', async () => {
    const s = await newSession();
    const call = () =>
      token(
        req(`/api/v1/join/${s.joinCode}/token`, { method: 'POST', body: { anonId, lang: 'en' }, headers: ip(1) }),
        ctx({ code: s.joinCode }),
      );
    for (let i = 0; i < 10; i++) {
      const r = await call();
      expect(r.status).toBe(409);
      expect(await errorCode(r)).toBe('SESSION_NOT_LIVE');
    }
    const limited = await call();
    expect(limited.status).toBe(429);
    expect(await errorCode(limited)).toBe('RATE_LIMITED');
    // Otra IP no está limitada.
    const otherIp = await token(
      req(`/api/v1/join/${s.joinCode}/token`, { method: 'POST', body: { anonId, lang: 'en' }, headers: ip(2) }),
      ctx({ code: s.joinCode }),
    );
    expect(otherIp.status).toBe(409);
  });

  it('token con anonId mal formado → 400', async () => {
    const s = await newSession();
    const r = await token(
      req(`/api/v1/join/${s.joinCode}/token`, { method: 'POST', body: { anonId: 'X', lang: 'en' }, headers: ip(3) }),
      ctx({ code: s.joinCode }),
    );
    expect(r.status).toBe(400);
  });

  it('projector-token: clave correcta → credenciales; errónea → 403; sesión inexistente → 404', async () => {
    const s = await newSession();
    const key = new URL(s.projectorUrl).searchParams.get('k') ?? '';
    const ok = await projector(
      req(`/api/v1/sessions/${s.sessionId}/projector-token?k=${encodeURIComponent(key)}`, { method: 'POST' }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(ok.status).toBe(200);
    expect(LiveKitCredentialsSchema.parse(await ok.json()).identity).toMatch(/^projector_/);
    const bad = await projector(
      req(`/api/v1/sessions/${s.sessionId}/projector-token?k=mala`, { method: 'POST' }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(bad.status).toBe(403);
    const none = await projector(
      req(`/api/v1/sessions/${s.sessionId}/projector-token`, { method: 'POST' }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(none.status).toBe(403);
    const missing = await projector(
      req('/api/v1/sessions/nonexistent0/projector-token?k=x', { method: 'POST' }),
      ctx({ sessionId: 'nonexistent0' }),
    );
    expect(missing.status).toBe(404);
  });

  it('feedback: 201 y se guarda sin IP; rating fuera de rango → 400; 4.ª por minuto → 429', async () => {
    const s = await newSession();
    const send = (body: unknown, n = 5) =>
      postFeedback(
        req(`/api/v1/sessions/${s.sessionId}/feedback`, { method: 'POST', body, headers: ip(n) }),
        ctx({ sessionId: s.sessionId }),
      );
    expect((await send({ lang: 'en', rating: 5, comment: 'Great!' })).status).toBe(201);
    expect((await send({ lang: 'fr', rating: 4 })).status).toBe(201);
    expect((await send({ lang: 'en', rating: 9 })).status).toBe(400);
    expect((await send({ lang: 'en', rating: 3 })).status).toBe(429);
    const rows = await getDb().select().from(feedback).where(eq(feedback.sessionId, s.sessionId));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.lang === 'en')?.comment).toBe('Great!');
    const missing = await postFeedback(
      req('/api/v1/sessions/nonexistent0/feedback', {
        method: 'POST',
        body: { lang: 'en', rating: 5 },
        headers: ip(6),
      }),
      ctx({ sessionId: 'nonexistent0' }),
    );
    expect(missing.status).toBe(404);
  });

  describe.skipIf(!process.env.LIVEKIT_IT)('con LiveKit', () => {
    it('sesión live → token de oyente con lang; idioma que no se traduce → 400', async () => {
      const s = await newSession();
      await setState(s.sessionId, 'live');
      const ok = await token(
        req(`/api/v1/join/${s.joinCode}/token`, { method: 'POST', body: { anonId, lang: 'fr' }, headers: ip(7) }),
        ctx({ code: s.joinCode }),
      );
      expect(ok.status).toBe(200);
      expect(LiveKitCredentialsSchema.parse(await ok.json()).identity).toBe(`listener_${anonId}`);
      const de = await token(
        req(`/api/v1/join/${s.joinCode}/token`, { method: 'POST', body: { anonId, lang: 'de' }, headers: ip(7) }),
        ctx({ code: s.joinCode }),
      );
      expect(de.status).toBe(400);
    });
  });
});
