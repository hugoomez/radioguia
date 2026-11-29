// E6 (BRIEFING §12.4) y replay sin red (plan A11/A14) con el driver LiveKit.
import { expect, test } from '@playwright/test';
import { createSession, endSession, probeState, probeStatus, visible } from '../../harness/api';

type St = { status: string; lanes: { lang: string; history: unknown[] }[] };

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'projector', 'Solo proyecto projector');
});

const projectorPath = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}&rt=livekit`;
};
const lanes = async (page: Parameters<typeof probeState>[0]) => (await probeState<St>(page, 'projector'))?.lanes ?? [];

test('E6: carriles es/en/fr/de con datos, live y summary al terminar', async ({ page, request, baseURL }) => {
  const s = await createSession(request, baseURL ?? '');
  await page.goto(projectorPath(s.projectorUrl));
  await expect.poll(() => probeStatus(page, 'projector'), { timeout: 15_000 }).toMatch(/^(waiting|live)$/);
  await expect.poll(() => probeStatus(page, 'projector'), { timeout: 20_000 }).toBe('live');
  for (const lang of ['es', 'en', 'fr', 'de']) await expect(visible(page, `lane-${lang}`)).toBeVisible();
  await expect
    .poll(async () => (await lanes(page)).filter((l) => l.history.length > 0).length, { timeout: 20_000 })
    .toBe(4);
  await endSession(s, baseURL ?? '');
  await expect.poll(() => probeStatus(page, 'projector'), { timeout: 20_000 }).toBe('summary');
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
    await expect.poll(() => probeStatus(page, 'projector'), { timeout: 15_000 }).toMatch(/^(waiting|live)$/);
    await page.waitForTimeout(1500); // deja terminar la precarga del replay
    await context.setOffline(true);
    await page.keyboard.press('r'); // atajo del proyector (ProjectorShell)
    await expect.poll(() => probeStatus(page, 'projector')).toBe('replay');
    await expect
      .poll(async () => (await lanes(page)).some((l) => l.history.length > 0), { timeout: 30_000 })
      .toBe(true);
  } finally {
    await context.setOffline(false);
    await endSession(s, baseURL ?? '');
  }
});
