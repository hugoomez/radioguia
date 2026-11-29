// Callbacks worker → web (BRIEFING §6.3): MetricsBatch cada 10 s y WorkerSummary al terminar.
// Si fallan: 3 intentos con espera exponencial y se descartan. Las métricas nunca bloquean la sesión.
import type { MetricsBatch, StartSessionRequest, WorkerSummary } from '@radioguia/contracts';
import type { Logger } from '../log';

export interface CallbackClient {
  metrics(batch: MetricsBatch): Promise<boolean>;
  summary(summary: WorkerSummary): Promise<boolean>;
}

export interface HttpCallbackOptions {
  attempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export function createHttpCallback(
  target: StartSessionRequest['callback'],
  log: Logger,
  opts: HttpCallbackOptions = {},
): CallbackClient {
  const attempts = opts.attempts ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 500;
  const timeoutMs = opts.timeoutMs ?? 3000;
  const doFetch = opts.fetch ?? fetch;
  const base = target.baseUrl.replace(/\/$/, '');

  async function post(path: string, body: unknown): Promise<boolean> {
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const res = await doFetch(`${base}${path}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${target.token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) return true;
        log.warn({ path, status: res.status, attempt }, 'callback rechazado');
      } catch (err) {
        log.warn({ path, attempt, err: (err as Error).message }, 'callback falló');
      }
      if (attempt < attempts - 1) await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
    }
    log.error({ path }, 'callback descartado tras los reintentos');
    return false;
  }

  return {
    metrics: (batch) => post(`/api/internal/sessions/${batch.sessionId}/metrics`, batch),
    summary: (summary) => post(`/api/internal/sessions/${summary.sessionId}/summary`, summary),
  };
}
