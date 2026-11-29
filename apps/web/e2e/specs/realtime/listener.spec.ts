// E2 y E3 (BRIEFING §12.4) con el driver LiveKit, LiveKit de Docker y mock-translator (plan A14).
import { expect, test } from '@playwright/test';
import { createSession, endSession, joinAsListener, probeAction, probeState, probeStatus } from '../../harness/api';

type St = {
  status: string;
  lang: string;
  history: { lang: string; text: string; seq: number }[];
  audio: { playing: boolean };
};

test.beforeEach(() => {
  test.skip(!['listener-android', 'listener-ios'].includes(test.info().project.name), 'Solo proyectos de oyente');
});

test('E2: entra en inglés, recibe un final en < 15 s y suena tr-en; E3: cambia a alemán sin recargar', async ({
  page,
  request,
  baseURL,
}) => {
  const s = await createSession(request, baseURL ?? '');
  const st = async () => (await probeState<St>(page, 'listener')) ?? ({ history: [], audio: {} } as unknown as St);
  try {
    await joinAsListener(page, s.joinCode, 'en');
    await expect.poll(() => probeStatus(page, 'listener'), { timeout: 15_000 }).toMatch(/^(waiting_guide|live)$/);
    await expect.poll(async () => (await st()).history.length, { timeout: 15_000 }).toBeGreaterThan(0);
    const en = await st();
    expect(en.lang).toBe('en');
    expect(en.history.every((l) => l.lang === 'en')).toBe(true);
    await expect.poll(async () => (await st()).audio.playing, { timeout: 10_000 }).toBe(true);

    const url = page.url();
    await probeAction(page, 'listener', 'setLang', 'de');
    await expect.poll(async () => (await st()).lang).toBe('de');
    await expect
      .poll(async () => (await st()).history.filter((l) => l.lang === 'de').length, { timeout: 15_000 })
      .toBeGreaterThan(0);
    expect(page.url()).toBe(url);
  } finally {
    await endSession(s, baseURL ?? '');
  }
});
