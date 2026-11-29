// Humo contra el despliegue (plan A08): `pnpm e2e:staging` con E2E_BASE_URL=https://… y las credenciales del
// usuario demo (DEMO_EMAIL, SEED_DEMO_PASSWORD). No corre en cada PR (playwright.config.ts lo ignora sin E2E_STAGING=1).
import { expect, test } from '@playwright/test';

const email = process.env.DEMO_EMAIL ?? 'demo@radioguia.test';
const password = process.env.SEED_DEMO_PASSWORD ?? '';

test.beforeEach(() => {
  test.skip(!['guide', 'listener-ios'].includes(test.info().project.name), 'Solo guide y listener-ios');
  test.skip(!password, 'Falta SEED_DEMO_PASSWORD');
});

test('el usuario demo crea y abre una sesión; un oyente iPhone entra con el código', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin;
  const login = await page.request.post('/api/auth/sign-in/email', { data: { email, password }, headers: { origin } });
  expect(login.status()).toBe(200);

  const tours = (await (await page.request.get('/api/v1/tours')).json()) as { tours: { id: string; title: string }[] };
  const demo = tours.tours.find((t) => t.title.includes('Oviedo')) ?? tours.tours[0];
  expect(demo, 'el usuario demo tiene al menos un tour').toBeTruthy();

  const created = await page.request.post(`/api/v1/tours/${demo?.id}/sessions`, { data: {}, headers: { origin } });
  expect(created.status()).toBe(201);
  const session = (await created.json()) as { sessionId: string; joinCode: string };
  const started = await page.request.post(`/api/v1/sessions/${session.sessionId}/start`, { headers: { origin } });
  expect(started.status()).toBe(200);

  try {
    const info = await page.request.get(`/api/v1/join/${session.joinCode}`);
    expect((await info.json()).state).toBe('live');
    const res = await page.goto(`/l/${session.joinCode}`);
    expect(res?.status()).toBe(200);
    // Subtítulos de verdad en el oyente: cuando exista el driver LiveKit (A09) y la pantalla de C.
  } finally {
    await page.request.post(`/api/v1/sessions/${session.sessionId}/end`, { headers: { origin } });
  }
});
