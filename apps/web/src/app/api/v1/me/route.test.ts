import { ApiErrorSchema, MeSchema } from '@radioguia/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as authPost } from '@/app/api/auth/[...all]/route';
import { signUpGuide } from '@/server/testing/guides';
import { cookieFrom, createTestDb, HAS_DB, req, type TestDb } from '@/server/testing/test-db';
import { GET, PATCH } from './route';

describe.skipIf(!HAS_DB)('/api/v1/me', () => {
  let tdb: TestDb;
  beforeAll(async () => {
    tdb = await createTestDb();
  }, 60_000);
  afterAll(async () => {
    await tdb?.drop();
  });

  it('registro → login → GET /me 200 con perfil plan guia', async () => {
    const { email, password } = await signUpGuide('Lucía');
    const login = await authPost(req('/api/auth/sign-in/email', { method: 'POST', body: { email, password } }));
    expect(login.status).toBe(200);
    const res = await GET(req('/api/v1/me', { cookie: cookieFrom(login) }));
    expect(res.status).toBe(200);
    const me = MeSchema.parse(await res.json());
    expect(me).toMatchObject({ email, displayName: 'Lucía', plan: 'guia', tipUrl: null });
    expect(me.usage).toMatchObject({ translationMinutes: 0, quotaMinutes: 300 });
  });

  it('sin cookie → 401 con ApiErrorSchema', async () => {
    const res = await GET(req('/api/v1/me'));
    expect(res.status).toBe(401);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe('UNAUTHORIZED');
  });

  it('PATCH /me actualiza y rechaza tipUrl inválida con 400 VALIDATION', async () => {
    const { cookie } = await signUpGuide();
    const ok = await PATCH(
      req('/api/v1/me', { method: 'PATCH', cookie, body: { city: 'Gijón', tipUrl: 'https://example.com/tip' } }),
    );
    expect(ok.status).toBe(200);
    expect(MeSchema.parse(await ok.json())).toMatchObject({ city: 'Gijón', tipUrl: 'https://example.com/tip' });

    const bad = await PATCH(req('/api/v1/me', { method: 'PATCH', cookie, body: { tipUrl: 'no es una url' } }));
    expect(bad.status).toBe(400);
    expect(ApiErrorSchema.parse(await bad.json()).error.code).toBe('VALIDATION');
  });
});
