// E7 (BRIEFING §12.4): código inexistente y sesión programada. (Sala llena: cubierto en los tests de la API, A06.)
import { expect, test } from '@playwright/test';
import { createSession, visible } from '../../harness/api';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'listener-android', 'Solo listener-android');
});

test('E7: código inexistente → not_found', async ({ page }) => {
  await page.goto('/l/ZZZZZZ?rt=livekit');
  await expect(visible(page, 'listener-status')).toHaveText('not_found', { timeout: 10_000 });
});

test('E7: sesión aún no abierta → scheduled', async ({ page, request, baseURL }) => {
  const s = await createSession(request, baseURL ?? '', { start: false });
  await page.goto(`/l/${s.joinCode.toLowerCase()}?rt=livekit`);
  await expect(visible(page, 'listener-status')).toHaveText('scheduled', { timeout: 10_000 });
});
