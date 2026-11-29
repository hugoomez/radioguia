// Cliente HTTP del worker de traducción (plan A05, BRIEFING §6.3). Mismo contrato para apps/translator y
// tools/mock-translator. Bearer WORKER_SHARED_SECRET, timeout 5 s, respuestas validadas.
import { type StartSessionRequest, type StatusEvent, StatusEventSchema } from '@radioguia/contracts';
import { z } from 'zod';
import { env } from './env';

export class WorkerError extends Error {
  constructor(
    message: string,
    public status: number | null,
  ) {
    super(message);
    this.name = 'WorkerError';
  }
}

const StartResponseSchema = z.object({ state: z.enum(['starting', 'live']) });
const StopResponseSchema = z.object({ state: z.literal('ending') });
export const HealthSchema = z.object({
  ok: z.literal(true),
  version: z.string(),
  sessions: z.number(),
  uptimeSec: z.number(),
});
export type WorkerHealth = z.infer<typeof HealthSchema>;
export type StopReason = 'guide_ended' | 'admin' | 'timeout';

const TIMEOUT_MS = 5000;

async function call<S extends z.ZodType>(
  method: 'GET' | 'POST',
  path: string,
  schema: S,
  body?: unknown,
  auth = true,
): Promise<z.output<S>> {
  const headers: Record<string, string> = {};
  if (auth) headers.authorization = `Bearer ${env.workerSharedSecret}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${env.workerUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (err) {
    throw new WorkerError(`Worker inaccesible (${method} ${path}): ${(err as Error).message}`, null);
  }
  const text = await res.text();
  if (!res.ok) throw new WorkerError(`Worker ${res.status} en ${method} ${path}: ${text.slice(0, 300)}`, res.status);
  const parsed = schema.safeParse(text ? JSON.parse(text) : {});
  if (!parsed.success) throw new WorkerError(`Respuesta del worker fuera de contrato en ${path}`, res.status);
  return parsed.data;
}

export const workerClient = {
  start(req: StartSessionRequest) {
    return call('POST', `/v1/sessions/${req.sessionId}/start`, StartResponseSchema, req);
  },
  stop(sessionId: string, reason: StopReason = 'guide_ended') {
    return call('POST', `/v1/sessions/${sessionId}/stop`, StopResponseSchema, { reason });
  },
  async prewarm(sessionId: string): Promise<void> {
    await call('POST', `/v1/sessions/${sessionId}/prewarm`, z.unknown(), {});
  },
  stats(sessionId: string): Promise<StatusEvent> {
    return call('GET', `/v1/sessions/${sessionId}/stats`, StatusEventSchema);
  },
  health(): Promise<WorkerHealth> {
    return call('GET', '/healthz', HealthSchema, undefined, false);
  },
};

/** Reintenta `fn` hasta `attempts` veces con `delayMs` entre intentos. */
export async function withRetries<T>(fn: () => Promise<T>, attempts = 3, delayMs = 1000): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw last;
}
