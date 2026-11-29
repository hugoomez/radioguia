// Llamadas a la API REST que necesita el driver de LiveKit (BRIEFING §6.2). `RealtimeProviderProps` (contrato) no
// admite un ApiClient, así que el paquete trae este cliente mínimo: `fetch` relativo con cookies, respuestas
// validadas con los esquemas del contrato y errores `ApiError`. Los tests lo sustituyen con `configureRealtime`.
import {
  ApiError,
  ApiErrorSchema,
  type JoinInfo,
  JoinInfoSchema,
  type ListenerTokenRequest,
  type LiveKitCredentials,
  LiveKitCredentialsSchema,
  type SessionStarted,
  SessionStartedSchema,
  type SessionSummary,
  SessionSummarySchema,
} from '@radioguia/contracts';
import { z } from 'zod';

export interface RealtimeApi {
  joinInfo(code: string): Promise<JoinInfo>;
  listenerToken(code: string, input: ListenerTokenRequest): Promise<LiveKitCredentials>;
  startSession(sessionId: string): Promise<SessionStarted>;
  guideToken(sessionId: string): Promise<LiveKitCredentials>;
  endSession(sessionId: string): Promise<void>;
  projectorToken(sessionId: string, key: string): Promise<LiveKitCredentials>;
  /** GET /sessions/:id/projector-info?k= → JoinInfo (ruta de A para el proyector; mismo esquema que /join/:code). */
  projectorInfo(sessionId: string, key: string): Promise<JoinInfo>;
  sessionSummary(sessionId: string): Promise<SessionSummary>;
}

export function createRestApi(baseUrl = '', fetchImpl: typeof fetch = (...a) => fetch(...a)): RealtimeApi {
  const base = baseUrl.replace(/\/$/, '');
  async function call<S extends z.ZodType>(method: string, path: string, schema: S, body?: unknown) {
    let res: Response;
    try {
      res = await fetchImpl(`${base}/api/v1${path}`, {
        method,
        credentials: 'include',
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      });
    } catch (err) {
      throw new ApiError('INTERNAL', `Sin conexión: ${(err as Error).message}`, 0);
    }
    const text = await res.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = undefined;
    }
    if (!res.ok) {
      const e = ApiErrorSchema.safeParse(data);
      if (e.success) throw new ApiError(e.data.error.code, e.data.error.message, res.status, e.data.error.details);
      throw new ApiError(res.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL', `Error ${res.status}`, res.status);
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) throw new ApiError('INTERNAL', `Respuesta fuera de contrato en ${path}`, res.status);
    return parsed.data as z.output<S>;
  }
  const enc = encodeURIComponent;
  const code = (c: string) => enc(c.trim().toUpperCase());
  return {
    joinInfo: (c) => call('GET', `/join/${code(c)}`, JoinInfoSchema),
    listenerToken: (c, input) => call('POST', `/join/${code(c)}/token`, LiveKitCredentialsSchema, input),
    startSession: (id) => call('POST', `/sessions/${enc(id)}/start`, SessionStartedSchema),
    guideToken: (id) => call('POST', `/sessions/${enc(id)}/token/guide`, LiveKitCredentialsSchema),
    endSession: async (id) => {
      await call('POST', `/sessions/${enc(id)}/end`, z.unknown());
    },
    projectorToken: (id, key) =>
      call('POST', `/sessions/${enc(id)}/projector-token?k=${enc(key)}`, LiveKitCredentialsSchema),
    projectorInfo: (id, key) => call('GET', `/sessions/${enc(id)}/projector-info?k=${enc(key)}`, JoinInfoSchema),
    sessionSummary: (id) => call('GET', `/sessions/${enc(id)}/summary`, SessionSummarySchema),
  };
}
