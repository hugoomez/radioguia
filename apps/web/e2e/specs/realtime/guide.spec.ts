// Guía con micrófono falso (Chromium --use-file-for-fake-audio-capture) y el driver LiveKit (A10/A14).
// El job e2e compila la web con NEXT_PUBLIC_MOCK_API=1, así que "Preparar emisión" crearía la sesión en la API
// simulada: se crea por la API real y se abre directamente la consola (/app/directo/<id>), que activa el hook con
// ese id. La comprobación previa y "en directo" se lanzan por la sonda; "Terminar tour" con los botones de C.
import { expect, test } from '@playwright/test';
import { createSession, endSession, probeAction, probeStatus, visible } from '../../harness/api';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'guide', 'Solo proyecto guide');
});

test('preflight en verde → ready → goLive → live; terminar → ended', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  // page.request comparte cookies con la página: la consola del guía queda con sesión iniciada.
  const s = await createSession(page.request, baseURL ?? '', { start: false });
  try {
    await page.goto(`/app/directo/${s.sessionId}?rt=livekit`);
    await expect.poll(() => probeStatus(page, 'guide'), { timeout: 15_000 }).not.toBe('-');
    await probeAction(page, 'guide', 'runPreflight');
    await expect.poll(() => probeStatus(page, 'guide'), { timeout: 30_000 }).toBe('ready');
    await probeAction(page, 'guide', 'goLive');
    await expect.poll(() => probeStatus(page, 'guide'), { timeout: 15_000 }).toMatch(/^(live|paused)$/);
    await visible(page, 'guide-end').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Terminar tour' }).click();
    await expect.poll(() => probeStatus(page, 'guide'), { timeout: 15_000 }).toBe('ended');
  } finally {
    await endSession(s, baseURL ?? '');
  }
});
