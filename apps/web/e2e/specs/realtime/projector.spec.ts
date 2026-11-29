// E6 (BRIEFING §12.4) y replay sin red (plan A11/A14) con el driver LiveKit.
import { expect, test } from '@playwright/test';
import { createSession, endSession, hookState, visible } from '../../harness/api';

type St = { status: string; lanes: { lang: string; history: unknown[] }[] };

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'projector', 'Solo proyecto projector');
});

const projectorPath = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}&rt=livekit`;
};

test('E6: carriles es/en/fr/de con datos, live y summary al terminar', async ({ page, request, baseURL }) => {
  const s = await createSession(request, baseURL ?? '');
  await page.goto(projectorPath(s.projectorUrl));
  await expect(visible(page, 'projector-status')).toHaveText(/^(waiting|live)$/, { timeout: 15_000 });
  for (const lang of ['es', 'en', 'fr', 'de']) await expect(visible(page, `lane-${lang}`)).toBeVisible();
  await expect(visible(page, 'projector-status')).toHaveText('live', { timeout: 20_000 });
  await expect
    .poll(async () => (await hookState<St>(page)).lanes.filter((l) => l.history.length > 0).length, { timeout: 20_000 })
    .toBe(4);
  await endSession(s, baseURL ?? '');
  await expect(visible(page, 'projector-status')).toHaveText('summary', { timeout: 20_000 });
});

test('replay sin red: abre el proyector, se corta la red y R reproduce la demo', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const s = await createSession(request, baseURL ?? '');
  try {
    await page.goto(projectorPath(s.projectorUrl));
    await expect(visible(page, 'projector-status')).toHaveText(/^(waiting|live)$/, { timeout: 15_000 });
    await page.waitForTimeout(1500); // deja terminar la precarga del replay
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Replay', exact: true }).filter({ visible: true }).click();
    await expect(visible(page, 'projector-status')).toHaveText('replay');
    await expect
      .poll(async () => (await hookState<St>(page)).lanes.some((l) => l.history.length > 0), { timeout: 30_000 })
      .toBe(true);
  } finally {
    await context.setOffline(false);
    await endSession(s, baseURL ?? '');
  }
});
