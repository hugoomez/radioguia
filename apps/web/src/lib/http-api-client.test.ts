// HttpApiClient contra los route handlers reales (BD efímera), sin servidor: `createInProcessFetch`.
import { ApiError, MeSchema } from '@radioguia/contracts';
import { seed } from '@radioguia/db/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '@/server/db';
import { createInProcessFetch } from '@/server/testing/in-process-fetch';
import { createTestDb, HAS_DB, TEST_APP_URL, type TestDb } from '@/server/testing/test-db';
import { HttpApiClient } from './http-api-client';

const newClient = () => new HttpApiClient({ baseUrl: TEST_APP_URL, fetch: createInProcessFetch() });

describe('HttpApiClient sin red', () => {
  it('un fallo de red se convierte en ApiError INTERNAL', async () => {
    const api = new HttpApiClient({
      baseUrl: 'http://localhost:1',
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as typeof fetch,
    });
    await expect(api.listTours()).rejects.toMatchObject({ code: 'INTERNAL', status: 0 });
  });
});

describe.skipIf(!HAS_DB)('HttpApiClient contra la API', () => {
  let tdb: TestDb;
  beforeAll(async () => {
    tdb = await createTestDb();
    await seed(getDb(), 'contraseña-demo');
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });

  it('auth: signUp (con ciudad), me, updateMe, signOut, signIn y errores', async () => {
    const api = newClient();
    expect(await api.me()).toBeNull();
    await expect(api.listTours()).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    const email = `http${Date.now()}@radioguia.test`;
    const me = await api.signUp({ email, password: 'contraseña-larga', displayName: 'Ana', city: 'Avilés' });
    expect(MeSchema.parse(me)).toMatchObject({ email, displayName: 'Ana', city: 'Avilés', plan: 'guia' });
    expect((await api.updateMe({ city: 'Gijón' })).city).toBe('Gijón');
    await expect(api.updateMe({ tipUrl: 'no-url' })).rejects.toMatchObject({ code: 'VALIDATION', status: 400 });
    await api.signOut();
    expect(await api.me()).toBeNull();
    await expect(api.signIn({ email, password: 'mala-contraseña' })).rejects.toBeInstanceOf(ApiError);
    expect((await api.signIn({ email, password: 'contraseña-larga' })).email).toBe(email);
  });

  it('el usuario demo del seed entra y ve el tour de Oviedo', async () => {
    const api = newClient();
    const me = await api.signIn({ email: 'demo@radioguia.test', password: 'contraseña-demo' });
    expect(me.plan).toBe('demo');
    const tours = await api.listTours();
    expect(tours.map((t) => t.title)).toContain('Visita a la Catedral de Oviedo');
  });

  it('tours, glosario, sesiones y API pública', async () => {
    const api = newClient();
    await api.signUp({ email: `tours${Date.now()}@radioguia.test`, password: 'contraseña-larga', displayName: 'Guía' });
    const t = await api.createTour({ title: 'Prerrománico', targetLangs: ['en', 'de'] });
    expect((await api.listTours()).map((x) => x.id)).toContain(t.id);
    expect((await api.updateTour(t.id, { status: 'ready' })).status).toBe('ready');
    const terms = await api.putGlossary(t.id, [{ term: 'Santa María del Naranco', kind: 'place' }]);
    expect(terms).toHaveLength(1);
    expect((await api.getTour(t.id)).glossary).toHaveLength(1);
    await expect(api.putGlossary(t.id, [{ term: 'Á' }, { term: 'a' }])).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(api.createTour({ title: 'Cuatro', targetLangs: ['en', 'fr', 'de', 'it'] })).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
      status: 402,
    });
    const clone = await api.cloneDemoTour();
    expect(clone.glossaryCount).toBeGreaterThan(0);

    const s = await api.createSession(t.id, {});
    const info = await api.joinInfo(s.joinCode.toLowerCase());
    expect(info).toMatchObject({ sessionId: s.sessionId, state: 'scheduled', langs: ['es', 'en', 'de'] });
    await expect(api.listenerToken(s.joinCode, { anonId: 'abcdefghijklmnop', lang: 'en' })).rejects.toMatchObject({
      code: 'SESSION_NOT_LIVE',
    });
    const key = new URL(s.projectorUrl).searchParams.get('k') ?? '';
    expect((await api.projectorToken(s.sessionId, key)).identity).toMatch(/^projector_/);
    await expect(api.projectorToken(s.sessionId, 'mala')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await api.sendFeedback(s.sessionId, { lang: 'en', rating: 5, comment: 'Genial' });
    const sum = await api.sessionSummary(s.sessionId);
    expect(sum.feedback).toMatchObject({ count: 1, avg: 5 });
    await api.endSession(s.sessionId);
    await expect(api.startSession(s.sessionId)).rejects.toMatchObject({ code: 'SESSION_NOT_STARTABLE' });
    await expect(api.guideToken(s.sessionId)).rejects.toMatchObject({ status: 409 });
    await api.archiveTour(t.id);
    await expect(api.getTour(t.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
