import {
  ApiErrorSchema,
  GlossaryTermSchema,
  type TourCreate,
  TourDetailSchema,
  TourSchema,
} from '@radioguia/contracts';
import { seed } from '@radioguia/db/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { getDb } from '@/server/db';
import { signUpGuide } from '@/server/testing/guides';
import { createTestDb, ctx, HAS_DB, req, type TestDb } from '@/server/testing/test-db';
import { POST as cloneWithId } from './[tourId]/clone-demo/route';
import { PUT as putGlossary } from './[tourId]/glossary/route';
import { DELETE, GET as getOne, PATCH } from './[tourId]/route';
import { POST as cloneDemo } from './clone-demo/route';
import { POST as create, GET as list } from './route';

const errorCode = async (res: Response) => ApiErrorSchema.parse(await res.json()).error.code;
const newTour: TourCreate = { title: 'Ruta del prerrománico', targetLangs: ['en', 'fr'] };

describe.skipIf(!HAS_DB)('/api/v1/tours', () => {
  let tdb: TestDb;
  let cookie: string;
  let other: string;

  beforeAll(async () => {
    tdb = await createTestDb();
    cookie = (await signUpGuide('Lucía')).cookie;
    other = (await signUpGuide('Otro')).cookie;
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });

  async function createOne(body: unknown = newTour) {
    const res = await create(req('/api/v1/tours', { method: 'POST', cookie, body }));
    expect(res.status).toBe(201);
    return TourSchema.parse(await res.json());
  }

  it('CRUD completo: crear, listar, ver, editar y archivar', async () => {
    const t = await createOne();
    expect(t).toMatchObject({
      status: 'draft',
      glossaryCount: 0,
      city: 'Oviedo',
      description: '',
      lastSessionAt: null,
    });

    const listed = z
      .object({ tours: z.array(TourSchema) })
      .parse(await (await list(req('/api/v1/tours', { cookie }))).json());
    expect(listed.tours.map((x) => x.id)).toContain(t.id);

    const detail = TourDetailSchema.parse(
      await (await getOne(req(`/api/v1/tours/${t.id}`, { cookie }), ctx({ tourId: t.id }))).json(),
    );
    expect(detail.glossary).toEqual([]);

    const patched = await PATCH(
      req(`/api/v1/tours/${t.id}`, { method: 'PATCH', cookie, body: { title: 'Ruta nueva', status: 'ready' } }),
      ctx({ tourId: t.id }),
    );
    expect(patched.status).toBe(200);
    expect(TourSchema.parse(await patched.json())).toMatchObject({ title: 'Ruta nueva', status: 'ready' });

    const del = await DELETE(req(`/api/v1/tours/${t.id}`, { method: 'DELETE', cookie }), ctx({ tourId: t.id }));
    expect(del.status).toBe(204);
    const after = await getOne(req(`/api/v1/tours/${t.id}`, { cookie }), ctx({ tourId: t.id }));
    expect(after.status).toBe(404);
    const listedAfter = (await (await list(req('/api/v1/tours', { cookie }))).json()) as { tours: { id: string }[] };
    expect(listedAfter.tours.map((x) => x.id)).not.toContain(t.id);
  });

  it('otro guía → 403; tour inexistente → 404; sin sesión → 401', async () => {
    const t = await createOne();
    const forbidden = await getOne(req(`/api/v1/tours/${t.id}`, { cookie: other }), ctx({ tourId: t.id }));
    expect(forbidden.status).toBe(403);
    expect(await errorCode(forbidden)).toBe('FORBIDDEN');
    const patch = await PATCH(
      req(`/api/v1/tours/${t.id}`, { method: 'PATCH', cookie: other, body: { title: 'Mío' } }),
      ctx({ tourId: t.id }),
    );
    expect(patch.status).toBe(403);
    const missing = await getOne(req('/api/v1/tours/nonexistent0', { cookie }), ctx({ tourId: 'nonexistent0' }));
    expect(missing.status).toBe(404);
    expect((await list(req('/api/v1/tours'))).status).toBe(401);
  });

  it('plan guia con 4 idiomas → 402 QUOTA_EXCEEDED; datos inválidos → 400', async () => {
    const res = await create(
      req('/api/v1/tours', {
        method: 'POST',
        cookie,
        body: { title: 'Cuatro idiomas', targetLangs: ['en', 'fr', 'de', 'it'] },
      }),
    );
    expect(res.status).toBe(402);
    expect(await errorCode(res)).toBe('QUOTA_EXCEEDED');
    const bad = await create(req('/api/v1/tours', { method: 'POST', cookie, body: { title: 'x', targetLangs: [] } }));
    expect(bad.status).toBe(400);
    expect(await errorCode(bad)).toBe('VALIDATION');
  });

  it('PUT glossary reemplaza, conserva el orden y rechaza duplicados con distinta tilde', async () => {
    const t = await createOne();
    const put = (terms: unknown[]) =>
      putGlossary(
        req(`/api/v1/tours/${t.id}/glossary`, { method: 'PUT', cookie, body: { terms } }),
        ctx({ tourId: t.id }),
      );

    const ok = await put([
      { term: 'Cámara Santa', kind: 'place', translations: { en: 'Holy Chamber' } },
      { term: 'Alfonso II', kind: 'person' },
    ]);
    expect(ok.status).toBe(200);
    const body = z.object({ terms: z.array(GlossaryTermSchema) }).parse(await ok.json());
    expect(body.terms.map((x) => x.term)).toEqual(['Cámara Santa', 'Alfonso II']);

    const dup = await put([{ term: 'Cámara Santa' }, { term: 'camara  santa' }]);
    expect(dup.status).toBe(400);
    expect(await errorCode(dup)).toBe('VALIDATION');

    const tooMany = await put(Array.from({ length: 201 }, (_, i) => ({ term: `Término ${i}` })));
    expect(tooMany.status).toBe(400);

    const replaced = await put([{ term: 'Santo Sudario', kind: 'art' }]);
    expect((await replaced.json()).terms).toHaveLength(1);
    const detail = TourDetailSchema.parse(
      await (await getOne(req(`/api/v1/tours/${t.id}`, { cookie }), ctx({ tourId: t.id }))).json(),
    );
    expect(detail.glossaryCount).toBe(1);

    const otherPut = await putGlossary(
      req(`/api/v1/tours/${t.id}/glossary`, { method: 'PUT', cookie: other, body: { terms: [] } }),
      ctx({ tourId: t.id }),
    );
    expect(otherPut.status).toBe(403);
  });

  it('clone-demo copia el tour de Oviedo con su glosario (también con :tourId)', async () => {
    const seeded = await seed(getDb(), 'local-only');
    const res = await cloneDemo(req('/api/v1/tours/clone-demo', { method: 'POST', cookie }));
    expect(res.status).toBe(201);
    const t = TourSchema.parse(await res.json());
    expect(t).toMatchObject({
      title: 'Visita a la Catedral de Oviedo',
      status: 'ready',
      targetLangs: ['en', 'fr', 'de'],
    });
    expect(t.glossaryCount).toBe(seeded.glossaryTerms);

    const res2 = await cloneWithId(req('/api/v1/tours/x/clone-demo', { method: 'POST', cookie }));
    expect(res2.status).toBe(201);
    expect(TourSchema.parse(await res2.json()).id).not.toBe(t.id);
  });
});
