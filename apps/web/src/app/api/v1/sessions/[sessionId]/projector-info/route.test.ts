import { JoinInfoSchema, SessionCreatedSchema, TourSchema } from '@radioguia/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createSession } from '@/app/api/v1/tours/[tourId]/sessions/route';
import { POST as createTour } from '@/app/api/v1/tours/route';
import { signUpGuide } from '@/server/testing/guides';
import { createTestDb, ctx, HAS_DB, req, type TestDb } from '@/server/testing/test-db';
import { GET } from './route';

describe.skipIf(!HAS_DB)('GET /api/v1/sessions/:id/projector-info', () => {
  let tdb: TestDb;
  beforeAll(async () => {
    tdb = await createTestDb();
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });

  it('con la clave → JoinInfo; sin ella o errónea → 403; sesión inexistente → 404', async () => {
    const { cookie } = await signUpGuide('Lucía');
    const t = TourSchema.parse(
      await (
        await createTour(
          req('/api/v1/tours', { method: 'POST', cookie, body: { title: 'Catedral', targetLangs: ['en', 'de'] } }),
        )
      ).json(),
    );
    const s = SessionCreatedSchema.parse(
      await (
        await createSession(
          req(`/api/v1/tours/${t.id}/sessions`, { method: 'POST', cookie, body: {} }),
          ctx({ tourId: t.id }),
        )
      ).json(),
    );
    const key = new URL(s.projectorUrl).searchParams.get('k') ?? '';
    const ok = await GET(
      req(`/api/v1/sessions/${s.sessionId}/projector-info?k=${encodeURIComponent(key)}`),
      ctx({ sessionId: s.sessionId }),
    );
    expect(ok.status).toBe(200);
    expect(JoinInfoSchema.parse(await ok.json())).toMatchObject({
      sessionId: s.sessionId,
      joinCode: s.joinCode,
      langs: ['es', 'en', 'de'],
      tour: { title: 'Catedral', guideName: 'Lucía' },
    });
    expect(
      (await GET(req(`/api/v1/sessions/${s.sessionId}/projector-info`), ctx({ sessionId: s.sessionId }))).status,
    ).toBe(403);
    expect(
      (await GET(req(`/api/v1/sessions/${s.sessionId}/projector-info?k=x`), ctx({ sessionId: s.sessionId }))).status,
    ).toBe(403);
    expect(
      (await GET(req('/api/v1/sessions/nonexistent0/projector-info?k=x'), ctx({ sessionId: 'nonexistent0' }))).status,
    ).toBe(404);
  });
});
