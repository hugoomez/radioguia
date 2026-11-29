import { createHash } from 'node:crypto';
import {
  ApiErrorSchema,
  type MetricsBatch,
  SessionCreatedSchema,
  SessionSummarySchema,
  TourSchema,
  type WorkerSummary,
} from '@radioguia/contracts';
import { broadcastSession, sessionMetric, transcriptSegment, usageMonth } from '@radioguia/db';
import { eq } from 'drizzle-orm';
import { AccessToken } from 'livekit-server-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as feedback } from '@/app/api/v1/sessions/[sessionId]/feedback/route';
import { GET as summaryGet } from '@/app/api/v1/sessions/[sessionId]/summary/route';
import { POST as createSession } from '@/app/api/v1/tours/[tourId]/sessions/route';
import { POST as createTour } from '@/app/api/v1/tours/route';
import { getDb } from '@/server/db';
import { env } from '@/server/env';
import { feedbackLimiter } from '@/server/rate-limit';
import { signUpGuide } from '@/server/testing/guides';
import { createTestDb, ctx, HAS_DB, req, type TestDb } from '@/server/testing/test-db';
import { languageMinutes } from '@/server/usage';
import { POST as webhook } from './livekit/webhook/route';
import { POST as metrics } from './sessions/[sessionId]/metrics/route';
import { POST as summaryPost } from './sessions/[sessionId]/summary/route';

const bearer = () => ({ authorization: `Bearer ${env.internalCallbackSecret}` });

function workerSummary(sessionId: string, over: Partial<WorkerSummary> = {}): WorkerSummary {
  const lang = {
    listenersPeak: 4,
    lagP50Ms: 1800,
    lagP95Ms: 2600,
    lagMaxMs: 3900,
    segments: 20,
    droppedSegments: 1,
    ttsSeconds: 90,
    flags: 2,
  };
  return {
    sessionId,
    endedReason: 'guide_ended',
    durationSec: 600,
    speakingSec: 420,
    costUsd: 0.31,
    sourceListenersPeak: 3,
    langs: { en: lang, fr: { ...lang, ttsSeconds: 0 }, de: lang },
    transcript: [
      { seq: 0, lang: 'es', text: 'Bienvenidos.', atMs: 1000 },
      { seq: 0, lang: 'en', text: 'Welcome.', atMs: 1800 },
    ],
    ...over,
  };
}

async function signedWebhook(event: object) {
  const body = JSON.stringify(event);
  const at = new AccessToken(env.livekitApiKey, env.livekitApiSecret);
  at.sha256 = createHash('sha256').update(body).digest('base64');
  return new Request('http://localhost:3000/api/internal/livekit/webhook', {
    method: 'POST',
    headers: { authorization: await at.toJwt(), 'content-type': 'application/webhook+json' },
    body,
  });
}

describe('languageMinutes', () => {
  it('duración × idiomas con TTS activo', () => {
    expect(languageMinutes(workerSummary('abcdefghijkl'))).toBe(20); // 10 min × (en, de)
    expect(languageMinutes({ durationSec: 90, langs: {} })).toBe(0);
  });
});

describe.skipIf(!HAS_DB)('endpoints internos', () => {
  let tdb: TestDb;
  let cookie: string;
  let userId: string;
  let tourId: string;

  beforeAll(async () => {
    tdb = await createTestDb();
    const g = await signUpGuide('Lucía');
    cookie = g.cookie;
    userId = g.userId;
    const t = await createTour(
      req('/api/v1/tours', {
        method: 'POST',
        cookie,
        body: { title: 'Catedral', targetLangs: ['en', 'fr', 'de'], saveTranscript: true },
      }),
    );
    tourId = TourSchema.parse(await t.json()).id;
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });

  async function newSession(state: 'live' | 'scheduled' = 'live') {
    const res = await createSession(
      req(`/api/v1/tours/${tourId}/sessions`, { method: 'POST', cookie, body: {} }),
      ctx({ tourId }),
    );
    const s = SessionCreatedSchema.parse(await res.json());
    await getDb()
      .update(broadcastSession)
      .set({ state, startedAt: new Date() })
      .where(eq(broadcastSession.id, s.sessionId));
    return s.sessionId;
  }

  it('sin Bearer o con uno erróneo → 401', async () => {
    const id = await newSession();
    const r1 = await metrics(
      req(`/api/internal/sessions/${id}/metrics`, { method: 'POST', body: { sessionId: id, buckets: [] } }),
      ctx({ sessionId: id }),
    );
    expect(r1.status).toBe(401);
    expect(ApiErrorSchema.parse(await r1.json()).error.code).toBe('UNAUTHORIZED');
    const r2 = await summaryPost(
      req(`/api/internal/sessions/${id}/summary`, {
        method: 'POST',
        body: workerSummary(id),
        headers: { authorization: 'Bearer x' },
      }),
      ctx({ sessionId: id }),
    );
    expect(r2.status).toBe(401);
  });

  it('MetricsBatch → filas en session_metric', async () => {
    const id = await newSession();
    const bucket = {
      lang: 'en' as const,
      fromMs: 0,
      toMs: 10_000,
      lagP50Ms: 1500,
      lagP95Ms: 2400,
      lagMaxMs: 3000,
      queueMaxMs: 800,
      speedAvg: 1.05,
      segments: 4,
      droppedSegments: 0,
      ttsSeconds: 8.5,
      sttSeconds: 10,
      listenersMax: 3,
      flags: 0,
    };
    const batch: MetricsBatch = { sessionId: id, buckets: [bucket, { ...bucket, lang: 'fr' }] };
    const r = await metrics(
      req(`/api/internal/sessions/${id}/metrics`, { method: 'POST', body: batch, headers: bearer() }),
      ctx({ sessionId: id }),
    );
    expect(r.status).toBe(204);
    const rows = await getDb().select().from(sessionMetric).where(eq(sessionMetric.sessionId, id));
    expect(rows.map((x) => x.lang).sort()).toEqual(['en', 'fr']);
    expect(rows[0]?.speedAvg).toBeCloseTo(1.05);
  });

  it('WorkerSummary → ended, consumo sumado una sola vez, transcripción y resumen completo', async () => {
    const id = await newSession();
    feedbackLimiter.reset();
    await feedback(
      req(`/api/v1/sessions/${id}/feedback`, {
        method: 'POST',
        body: { lang: 'en', rating: 5, comment: 'Great' },
        headers: { 'x-forwarded-for': '1.1.1.1' },
      }),
      ctx({ sessionId: id }),
    );
    await feedback(
      req(`/api/v1/sessions/${id}/feedback`, {
        method: 'POST',
        body: { lang: 'de', rating: 4 },
        headers: { 'x-forwarded-for': '1.1.1.1' },
      }),
      ctx({ sessionId: id }),
    );
    const post = () =>
      summaryPost(
        req(`/api/internal/sessions/${id}/summary`, { method: 'POST', body: workerSummary(id), headers: bearer() }),
        ctx({ sessionId: id }),
      );
    expect((await post()).status).toBe(204);
    expect((await post()).status).toBe(204); // reintento del worker: no duplica

    const [row] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, id));
    expect(row).toMatchObject({ state: 'ended', endedReason: 'guide_ended' });
    expect(row?.endedAt).toBeInstanceOf(Date);
    const [usage] = await getDb().select().from(usageMonth).where(eq(usageMonth.userId, userId));
    expect(Number(usage?.translationMinutes)).toBe(20);
    const segs = await getDb().select().from(transcriptSegment).where(eq(transcriptSegment.sessionId, id));
    expect(segs).toHaveLength(2);

    const res = await summaryGet(req(`/api/v1/sessions/${id}/summary`, { cookie }), ctx({ sessionId: id }));
    const sum = SessionSummarySchema.parse(await res.json());
    expect(sum).toMatchObject({
      state: 'ended',
      durationSec: 600,
      speakingSec: 420,
      costUsd: 0.31,
      sourceListenersPeak: 3,
      feedback: { count: 2, avg: 4.5, comments: [{ lang: 'en', rating: 5, comment: 'Great' }] },
    });
    expect(Object.keys(sum.langs).sort()).toEqual(['de', 'en', 'fr']);
  });

  it('webhook con firma inválida → 401; room_finished firmado → ended', async () => {
    const id = await newSession();
    const bad = await webhook(
      new Request('http://localhost:3000/api/internal/livekit/webhook', {
        method: 'POST',
        headers: { authorization: 'no-es-un-jwt' },
        body: JSON.stringify({ event: 'room_finished', room: { name: `rg_${id}` } }),
      }),
    );
    expect(bad.status).toBe(401);
    const ok = await webhook(
      await signedWebhook({ event: 'room_finished', room: { name: `rg_${id}` }, id: 'EV_1', createdAt: '0' }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, outcome: 'ended' });
    const [row] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, id));
    expect(row?.state).toBe('ended');
    const other = await webhook(
      await signedWebhook({ event: 'room_finished', room: { name: 'otra-sala' }, id: 'EV_2', createdAt: '0' }),
    );
    expect(await other.json()).toEqual({ ok: true, outcome: 'ignored' });
  });
});
