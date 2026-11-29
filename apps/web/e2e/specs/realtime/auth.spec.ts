// A02 · Autenticación del guía contra la web real (Better Auth + Postgres de la CI).
// Las pantallas de registro son de C (aún placeholders): el registro va por la API, como haría el formulario.
import { expect, test } from '@playwright/test';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'guide', 'Solo en el proyecto guide');
});

test('registrarse, ver /me y llegar a /app', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:3000').origin;
  const email = `e2e${Date.now()}@radioguia.test`;
  const signUp = await page.request.post('/api/auth/sign-up/email', {
    data: { email, password: 'contraseña-e2e-larga', name: 'Guía e2e' },
    headers: { origin },
  });
  expect(signUp.status()).toBe(200);

  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  expect(await me.json()).toMatchObject({ email, displayName: 'Guía e2e', plan: 'guia' });

  const res = await page.goto('/app');
  expect(res?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/app');
});

test('sin sesión, /api/v1/me responde 401 con el formato del contrato', async ({ request }) => {
  const res = await request.get('/api/v1/me');
  expect(res.status()).toBe(401);
  expect((await res.json()).error.code).toBe('UNAUTHORIZED');
});
