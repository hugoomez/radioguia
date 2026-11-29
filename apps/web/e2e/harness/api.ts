// Arnés e2e (plan A14): guía de prueba, tour y sesión creados por la API pública, como haría la web.
// Necesita la web con BD (CI: job e2e con Postgres migrado) y, para `start`, LiveKit + mock-translator.
import type { APIRequestContext, Page } from '@playwright/test';

export interface LiveSession {
  sessionId: string;
  joinCode: string;
  projectorUrl: string;
  /** Cookie de sesión del guía (para /end, /summary…). */
  guide: APIRequestContext;
}

let seq = 0;

/** Registra un guía nuevo en `request` (que guarda la cookie). */
export async function signUpGuide(request: APIRequestContext, baseURL: string, name = 'Guía e2e') {
  seq += 1;
  const email = `e2e-${Date.now()}-${seq}@radioguia.test`;
  const res = await request.post('/api/auth/sign-up/email', {
    data: { email, password: 'contraseña-e2e-larga', name },
    headers: { origin: new URL(baseURL).origin },
  });
  if (res.status() !== 200) throw new Error(`sign-up ${res.status()}: ${await res.text()}`);
  return email;
}

/** Crea tour (en, fr, de) y sesión; con `start: true` la abre (el mock-translator entra en la sala). */
export async function createSession(
  request: APIRequestContext,
  baseURL: string,
  opts: { start?: boolean; langs?: string[] } = {},
): Promise<LiveSession> {
  const origin = new URL(baseURL).origin;
  await signUpGuide(request, baseURL);
  const tour = await request.post('/api/v1/tours', {
    data: { title: 'Catedral e2e', targetLangs: opts.langs ?? ['en', 'fr', 'de'] },
    headers: { origin },
  });
  if (tour.status() !== 201) throw new Error(`tour ${tour.status()}: ${await tour.text()}`);
  const { id } = (await tour.json()) as { id: string };
  const created = await request.post(`/api/v1/tours/${id}/sessions`, { data: {}, headers: { origin } });
  if (created.status() !== 201) throw new Error(`session ${created.status()}: ${await created.text()}`);
  const s = (await created.json()) as { sessionId: string; joinCode: string; projectorUrl: string };
  if (opts.start !== false) {
    const started = await request.post(`/api/v1/sessions/${s.sessionId}/start`, { headers: { origin } });
    if (started.status() !== 200) throw new Error(`start ${started.status()}: ${await started.text()}`);
  }
  return { ...s, guide: request };
}

export async function endSession(s: LiveSession, baseURL: string) {
  await s.guide.post(`/api/v1/sessions/${s.sessionId}/end`, { headers: { origin: new URL(baseURL).origin } });
}

/** Oyente con el driver LiveKit (`?rt=livekit`) en el idioma dado; pulsa "Empezar a escuchar". */
export async function joinAsListener(page: Page, code: string, lang: string) {
  await page.goto(`/l/${code}?rt=livekit&lang=${lang}`);
  await visible(page, 'listener-status')
    .filter({ hasText: /^(ready|connecting|waiting_guide|live)$/ })
    .waitFor();
  await page.getByRole('button', { name: 'Empezar a escuchar' }).filter({ visible: true }).click();
}

/** `getByTestId` solo de lo visible (Next 16 puede dejar copias ocultas de la ruta: issue #38). */
export function visible(page: Page, testId: string) {
  return page.getByTestId(testId).filter({ visible: true });
}

/** Estado del hook tal como lo pinta el placeholder (`<pre data-testid="hook-state">`). */
export async function hookState<T = Record<string, unknown>>(page: Page): Promise<T> {
  return JSON.parse((await visible(page, 'hook-state').textContent()) ?? '{}') as T;
}
