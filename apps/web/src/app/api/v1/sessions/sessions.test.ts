import {
  ApiErrorSchema,
  IDENTITY,
  LiveKitCredentialsSchema,
  SessionCreatedSchema,
  SessionStartedSchema,
  SessionSummarySchema,
  TourSchema,
} from '@radioguia/contracts';
import { broadcastSession, guideProfile } from '@radioguia/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createTour } from '@/app/api/v1/tours/route';
import { getDb } from '@/server/db';
import { listParticipants } from '@/server/livekit';
import { projectorKeyMatches } from '@/server/sessions';
import { signUpGuide } from '@/server/testing/guides';
import { createTestDb, ctx, HAS_DB, req, type TestDb } from '@/server/testing/test-db';
import { workerClient } from '@/server/worker-client';
import { POST as createSession } from '../tours/[tourId]/sessions/route';
import { POST as end } from './[sessionId]/end/route';
import { GET as qr } from './[sessionId]/qr.svg/route';
import { POST as start } from './[sessionId]/start/route';
import { GET as summary } from './[sessionId]/summary/route';
import { POST as guideToken } from './[sessionId]/token/guide/route';

const errorCode = async (res: Response) => ApiErrorSchema.parse(await res.json()).error.code;

describe.skipIf(!HAS_DB)('sesiones', () => {
  let tdb: TestDb;
  let cookie: string;
  let other: string;
  let userId: string;
  let tourId: string;

  beforeAll(async () => {
    tdb = await createTestDb();
    const g = await signUpGuide('Lucía');
    cookie = g.cookie;
    userId = g.userId;
    other = (await signUpGuide('Otro')).cookie;
    const res = await createTour(
      req('/api/v1/tours', { method: 'POST', cookie, body: { title: 'Catedral', targetLangs: ['en', 'fr'] } }),
    );
    tourId = TourSchema.parse(await res.json()).id;
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });

  async function newSession(body: unknown = {}) {
    const res = await createSession(
      req(`/api/v1/tours/${tourId}/sessions`, { method: 'POST', cookie, body }),
      ctx({ tourId }),
    );
    expect(res.status).toBe(201);
    return SessionCreatedSchema.parse(await res.json());
  }

  it('crear: scheduled, código, URLs y la clave del proyector solo como hash en la BD', async () => {
    const s = await newSession();
    expect(s.state).toBe('scheduled');
    expect(s.joinUrl).toMatch(new RegExp(`/l/${s.joinCode}$`));
    expect(s.qrSvgUrl).toMatch(new RegExp(`/api/v1/sessions/${s.sessionId}/qr.svg$`));
    const key = new URL(s.projectorUrl).searchParams.get('k') ?? '';
    expect(key.length).toBeGreaterThanOrEqual(40);
    const [row] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, s.sessionId));
    expect(row?.projectorKeyHash).not.toContain(key);
    expect(projectorKeyMatches(key, row?.projectorKeyHash ?? '')).toBe(true);
    expect(projectorKeyMatches('otra', row?.projectorKeyHash ?? '')).toBe(false);
    expect(row?.targetLangs).toEqual(['en', 'fr']);
  });

  it('customJoinCode: 403 en plan guia; en plan demo se usa y reemplaza la sesión anterior', async () => {
    const res = await createSession(
      req(`/api/v1/tours/${tourId}/sessions`, { method: 'POST', cookie, body: { customJoinCode: 'OVIEDO' } }),
      ctx({ tourId }),
    );
    expect(res.status).toBe(403);
    await getDb().update(guideProfile).set({ plan: 'demo' }).where(eq(guideProfile.userId, userId));
    const a = await newSession({ customJoinCode: 'OVIEDO' });
    const b = await newSession({ customJoinCode: 'OVIEDO' });
    expect(a.joinCode).toBe('OVIEDO');
    expect(b.joinCode).toBe('OVIEDO');
    const [old] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, a.sessionId));
    expect(old?.state).toBe('ended');
    await getDb().update(guideProfile).set({ plan: 'guia' }).where(eq(guideProfile.userId, userId));
  });

  it('otro guía → 403; sin sesión → 401; tour inexistente → 404', async () => {
    const s = await newSession();
    const r1 = await start(
      req(`/api/v1/sessions/${s.sessionId}/start`, { method: 'POST', cookie: other }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(r1.status).toBe(403);
    const r2 = await end(
      req(`/api/v1/sessions/${s.sessionId}/end`, { method: 'POST' }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(r2.status).toBe(401);
    const r3 = await createSession(
      req('/api/v1/tours/nonexistent0/sessions', { method: 'POST', cookie, body: {} }),
      ctx({ tourId: 'nonexistent0' }),
    );
    expect(r3.status).toBe(404);
  });

  it('end de una sesión sin empezar → ended; después start → 409 SESSION_NOT_STARTABLE', async () => {
    const s = await newSession();
    const r = await end(
      req(`/api/v1/sessions/${s.sessionId}/end`, { method: 'POST', cookie }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ state: 'ending' });
    const [row] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, s.sessionId));
    expect(row?.state).toBe('ended');
    const again = await start(
      req(`/api/v1/sessions/${s.sessionId}/start`, { method: 'POST', cookie }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(again.status).toBe(409);
    expect(await errorCode(again)).toBe('SESSION_NOT_STARTABLE');
    const tok = await guideToken(
      req(`/api/v1/sessions/${s.sessionId}/token/guide`, { method: 'POST', cookie }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(tok.status).toBe(409);
  });

  it('summary valida con SessionSummarySchema; qr.svg devuelve un SVG', async () => {
    const s = await newSession();
    const r = await summary(
      req(`/api/v1/sessions/${s.sessionId}/summary`, { cookie }),
      ctx({ sessionId: s.sessionId }),
    );
    expect(r.status).toBe(200);
    expect(SessionSummarySchema.parse(await r.json())).toMatchObject({ tourTitle: 'Catedral', state: 'scheduled' });
    const svg = await qr(req(`/api/v1/sessions/${s.sessionId}/qr.svg?theme=dark`), ctx({ sessionId: s.sessionId }));
    expect(svg.headers.get('content-type')).toContain('image/svg+xml');
    expect(await svg.text()).toContain('<svg');
  });

  // Con LiveKit de Docker y mock-translator en :8787 (LIVEKIT_IT=1; en CI, job e2e).
  describe.skipIf(!process.env.LIVEKIT_IT)('con LiveKit y mock-translator', () => {
    it('start → el mock se une a la sala; start dos veces es idempotente; end → ending', async () => {
      const s = await newSession();
      const r = await start(
        req(`/api/v1/sessions/${s.sessionId}/start`, { method: 'POST', cookie }),
        ctx({ sessionId: s.sessionId }),
      );
      expect(r.status).toBe(200);
      const started = SessionStartedSchema.parse(await r.json());
      expect(started.state).toBe('live');
      expect(started.guide.identity).toBe(IDENTITY.guide(userId));

      const deadline = Date.now() + 10_000;
      let joined = false;
      while (!joined && Date.now() < deadline) {
        joined = (await listParticipants(s.sessionId)).some((p) => p.identity === IDENTITY.translator);
        if (!joined) await new Promise((res) => setTimeout(res, 250));
      }
      expect(joined).toBe(true);

      const before = (await workerClient.health()).sessions;
      const r2 = await start(
        req(`/api/v1/sessions/${s.sessionId}/start`, { method: 'POST', cookie }),
        ctx({ sessionId: s.sessionId }),
      );
      expect(r2.status).toBe(200);
      expect((await workerClient.health()).sessions).toBe(before);

      const tok = await guideToken(
        req(`/api/v1/sessions/${s.sessionId}/token/guide`, { method: 'POST', cookie }),
        ctx({ sessionId: s.sessionId }),
      );
      LiveKitCredentialsSchema.parse(await tok.json());

      const e = await end(
        req(`/api/v1/sessions/${s.sessionId}/end`, { method: 'POST', cookie }),
        ctx({ sessionId: s.sessionId }),
      );
      expect(await e.json()).toEqual({ state: 'ending' });
      const [row] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, s.sessionId));
      expect(['ending', 'ended']).toContain(row?.state);
    }, 30_000);

    it('worker apagado → 503 WORKER_UNAVAILABLE tras 3 intentos y estado failed', async () => {
      const s = await newSession();
      const prev = process.env.WORKER_URL;
      process.env.WORKER_URL = 'http://127.0.0.1:9';
      try {
        const r = await start(
          req(`/api/v1/sessions/${s.sessionId}/start`, { method: 'POST', cookie }),
          ctx({ sessionId: s.sessionId }),
        );
        expect(r.status).toBe(503);
        expect(await errorCode(r)).toBe('WORKER_UNAVAILABLE');
      } finally {
        process.env.WORKER_URL = prev;
      }
      const [row] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, s.sessionId));
      expect(row?.state).toBe('failed');
    }, 30_000);
  });
});
