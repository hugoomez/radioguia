// Arnés e2e (plan A14): guía de prueba, tour y sesión creados por la API pública, como haría la web.
// Necesita la web con BD (CI: job e2e con Postgres migrado) y, para `start`, LiveKit + mock-translator.
import type { APIRequestContext, Page } from '@playwright/test';

export interface LiveSession {
  tourId: string;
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

/** Registra un guía y le crea un tour (en, fr, de). */
export async function createTour(request: APIRequestContext, baseURL: string, langs = ['en', 'fr', 'de']) {
  const origin = new URL(baseURL).origin;
  await signUpGuide(request, baseURL);
  const tour = await request.post('/api/v1/tours', {
    data: { title: 'Catedral e2e', targetLangs: langs },
    headers: { origin },
  });
  if (tour.status() !== 201) throw new Error(`tour ${tour.status()}: ${await tour.text()}`);
  return ((await tour.json()) as { id: string }).id;
}

/** Crea tour y sesión; con `start: true` (por defecto) la abre (el mock-translator entra en la sala). */
export async function createSession(
  request: APIRequestContext,
  baseURL: string,
  opts: { start?: boolean; langs?: string[] } = {},
): Promise<LiveSession> {
  const origin = new URL(baseURL).origin;
  const tourId = await createTour(request, baseURL, opts.langs);
  const created = await request.post(`/api/v1/tours/${tourId}/sessions`, { data: {}, headers: { origin } });
  if (created.status() !== 201) throw new Error(`session ${created.status()}: ${await created.text()}`);
  const s = (await created.json()) as { sessionId: string; joinCode: string; projectorUrl: string };
  if (opts.start !== false) {
    const started = await request.post(`/api/v1/sessions/${s.sessionId}/start`, { headers: { origin } });
    if (started.status() !== 200) throw new Error(`start ${started.status()}: ${await started.text()}`);
  }
  return { ...s, tourId, guide: request };
}

export async function endSession(s: LiveSession, baseURL: string) {
  await s.guide.post(`/api/v1/sessions/${s.sessionId}/end`, { headers: { origin: new URL(baseURL).origin } });
}

type ProbeKind = 'listener' | 'guide' | 'projector';

/**
 * Estado del hook de tiempo real (sonda `window.__rgE2E` de packages/realtime-client/src/hooks.ts, activa con
 * `?rt=` en la URL). `null` mientras el hook no se ha montado.
 */
export async function probeState<T = Record<string, unknown>>(page: Page, kind: ProbeKind): Promise<T | null> {
  return page.evaluate((k) => {
    const w = window as unknown as { __rgE2E?: Record<string, { state(): unknown }> };
    return (w.__rgE2E?.[k]?.state() ?? null) as never;
  }, kind);
}

/** Llama a una acción del hook (por ejemplo `setLang`) a través de la sonda. */
export async function probeAction(page: Page, kind: ProbeKind, action: string, ...args: unknown[]) {
  await page.evaluate(
    async ([k, a, rest]) => {
      const w = window as unknown as {
        __rgE2E?: Record<string, { actions: Record<string, (...x: unknown[]) => unknown> }>;
      };
      const fn = w.__rgE2E?.[k as string]?.actions[a as string];
      if (!fn) throw new Error(`sonda ${k}.${a} no disponible`);
      await fn(...(rest as unknown[]));
    },
    [kind, action, args] as const,
  );
}

/** Estado (`status`) del hook, o `'-'` si aún no está montado. */
export async function probeStatus(page: Page, kind: ProbeKind): Promise<string> {
  return ((await probeState<{ status: string }>(page, kind))?.status ?? '-') as string;
}

/** Oyente con el driver LiveKit (`?rt=livekit`) en el idioma dado; pulsa "Empezar a escuchar". */
export async function joinAsListener(page: Page, code: string, lang: string) {
  await page.goto(`/l/${code}?rt=livekit&lang=${lang}`);
  await visible(page, 'start-listening').click();
}

/** `getByTestId` solo de lo visible (Next 16 puede dejar copias ocultas de la ruta: issue #38). */
export function visible(page: Page, testId: string) {
  return page.getByTestId(testId).filter({ visible: true }).first();
}
