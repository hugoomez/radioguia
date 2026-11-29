// Guía con micrófono falso (Chromium --use-file-for-fake-audio-capture): "Preparar emisión" crea la sesión y lanza
// la comprobación previa; en verde → "Empezar" → live; terminar → ended (A10/A14).
import { expect, test } from '@playwright/test';
import { createTour, probeStatus, visible } from '../../harness/api';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'guide', 'Solo proyecto guide');
});

test('preflight en verde → ready → goLive → live; terminar → ended', async ({ page, baseURL }) => {
  // page.request comparte cookies con la página: la consola del guía queda con sesión iniciada.
  const tourId = await createTour(page.request, baseURL ?? '');
  await page.goto(`/app/tours/${tourId}/emitir?rt=livekit`);
  await expect.poll(() => probeStatus(page, 'guide'), { timeout: 30_000 }).toBe('ready');
  await visible(page, 'go-live').click();
  await expect.poll(() => probeStatus(page, 'guide'), { timeout: 15_000 }).toMatch(/^(live|paused)$/);
  await page.waitForURL(/\/app\/directo\//);
  await visible(page, 'guide-end').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Terminar tour' }).click();
  await expect.poll(() => probeStatus(page, 'guide'), { timeout: 15_000 }).toBe('ended');
});
