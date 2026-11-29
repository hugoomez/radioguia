// E7 (BRIEFING §12.4): código inexistente y sesión programada. (Sala llena: cubierto en los tests de la API, A06.)
// El estado sale de la sonda oculta de C (`listener-status`), que existe antes de cargar el tiempo real.
import { expect, test } from '@playwright/test';
import { createSession } from '../../harness/api';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'listener-android', 'Solo listener-android');
});

test('E7: código inexistente → not_found', async ({ page }) => {
  await page.goto('/l/ZZZZZZ?rt=livekit');
  await expect(
    page
      .getByTestId('listener-status')
      .filter({ hasText: /^not_found$/ })
      .first(),
  ).toBeAttached({
    timeout: 10_000,
  });
});

test('E7: sesión aún no abierta → scheduled', async ({ page, request, baseURL }) => {
  const s = await createSession(request, baseURL ?? '', { start: false });
  await page.goto(`/l/${s.joinCode.toLowerCase()}?rt=livekit`);
  await expect(
    page
      .getByTestId('listener-status')
      .filter({ hasText: /^scheduled$/ })
      .first(),
  ).toBeAttached({
    timeout: 10_000,
  });
});
