// A18: cabeceras de seguridad en las respuestas y ninguna violación de CSP al usar el oyente con LiveKit.
import { expect, test } from '@playwright/test';
import { createSession, endSession, joinAsListener, probeStatus } from '../../harness/api';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'listener-android', 'Solo listener-android');
});

test('cabeceras y sin errores de CSP al escuchar', async ({ page, request, baseURL }) => {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to (connect|load|execute)/i.test(m.text())) violations.push(m.text());
  });
  const res = await page.goto('/');
  const h = res?.headers() ?? {};
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['permissions-policy']).toContain('microphone=(self)');
  expect(h['x-content-type-options']).toBe('nosniff');

  const s = await createSession(request, baseURL ?? '');
  try {
    await joinAsListener(page, s.joinCode, 'en');
    await expect.poll(() => probeStatus(page, 'listener'), { timeout: 15_000 }).toMatch(/^(waiting_guide|live)$/);
    expect(violations).toEqual([]);
  } finally {
    await endSession(s, baseURL ?? '');
  }
});
