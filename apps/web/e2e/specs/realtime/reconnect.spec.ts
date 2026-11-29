// E4 (BRIEFING §12.4): sin red 5 s → aviso → vuelve y siguen llegando subtítulos (plan A12/A14).
import { expect, test } from '@playwright/test';
import { createSession, endSession, hookState, joinAsListener, visible } from '../../harness/api';

type St = { status: string; history: { seq: number }[] };

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'listener-android', 'Solo listener-android');
});

test('E4: modo avión 5 s → offline/reconnecting → recupera y el historial sigue creciendo', async ({
  page,
  context,
  request,
  baseURL,
}) => {
  const s = await createSession(request, baseURL ?? '');
  try {
    await joinAsListener(page, s.joinCode, 'en');
    await expect.poll(async () => (await hookState<St>(page)).history.length, { timeout: 15_000 }).toBeGreaterThan(0);
    const before = Math.max(...(await hookState<St>(page)).history.map((l) => l.seq));

    await context.setOffline(true);
    await expect(visible(page, 'listener-status')).toHaveText(/^(offline|reconnecting)$/, { timeout: 5000 });
    await page.waitForTimeout(5000);
    await context.setOffline(false);

    await expect(visible(page, 'listener-status')).toHaveText(/^(live|waiting_guide)$/, { timeout: 20_000 });
    await expect
      .poll(async () => Math.max(...(await hookState<St>(page)).history.map((l) => l.seq)), { timeout: 20_000 })
      .toBeGreaterThan(before);
  } finally {
    await endSession(s, baseURL ?? '');
  }
});
