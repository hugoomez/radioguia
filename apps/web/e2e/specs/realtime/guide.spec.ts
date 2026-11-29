// Guía con micrófono falso (Chromium --use-file-for-fake-audio-capture): preflight en verde y emisión (A10/A14).
import { expect, test } from '@playwright/test';
import { createSession, endSession, visible } from '../../harness/api';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'guide', 'Solo proyecto guide');
});

test('preflight en verde → ready → goLive → live; terminar → ended', async ({ page, baseURL }) => {
  // page.request comparte cookies con la página: la consola del guía queda con sesión iniciada.
  const s = await createSession(page.request, baseURL ?? '', { start: false });
  try {
    await page.goto(`/app/directo/${s.sessionId}?rt=livekit`);
    await expect(visible(page, 'guide-status')).toHaveText('idle', { timeout: 10_000 });
    await page.getByRole('button', { name: 'Comprobación previa' }).filter({ visible: true }).click();
    await expect(visible(page, 'guide-status')).toHaveText('ready', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Empezar a emitir' }).filter({ visible: true }).click();
    await expect(visible(page, 'guide-status')).toHaveText(/^(live|paused)$/, { timeout: 10_000 });
    await page.getByRole('button', { name: 'Terminar tour' }).filter({ visible: true }).click();
    await expect(visible(page, 'guide-status')).toHaveText('ended', { timeout: 15_000 });
  } finally {
    await endSession(s, baseURL ?? '');
  }
});
