// HttpApiClient: la API real (plan A07). `fetch` relativo con credenciales, respuestas validadas con Zod y errores
// tipados (`ApiError`) a partir de `ApiErrorSchema`. El registro y el login van por el cliente de Better Auth.
import {
  type ApiClient,
  ApiError,
  ApiErrorSchema,
  type FeedbackCreate,
  type GlossaryTermInput,
  GlossaryTermSchema,
  JoinInfoSchema,
  type ListenerTokenRequest,
  LiveKitCredentialsSchema,
  type Me,
  MeSchema,
  type MeUpdate,
  type SessionCreate,
  SessionCreatedSchema,
  SessionStartedSchema,
  SessionSummarySchema,
  type TourCreate,
  TourDetailSchema,
  TourSchema,
  type TourUpdate,
} from '@radioguia/contracts';
import { createAuthClient } from 'better-auth/client';
import { z } from 'zod';

export interface HttpApiClientOptions {
  /** Origen de la API. En el navegador, '' (mismo origen). En Node (tests, scripts), absoluto. */
  baseUrl?: string;
  /** `fetch` alternativo (tests). Debe gestionar las cookies si se usa fuera del navegador. */
  fetch?: typeof fetch;
}

const ToursSchema = z.object({ tours: z.array(TourSchema) });
const TermsSchema = z.object({ terms: z.array(GlossaryTermSchema) });
const Ignore = z.unknown();

export class HttpApiClient implements ApiClient {
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;
  private readonly auth: ReturnType<typeof createAuthClient>;

  constructor(options: HttpApiClientOptions = {}) {
    this.base = (options.baseUrl ?? '').replace(/\/$/, '');
    this.fetchImpl = options.fetch ?? ((...args) => fetch(...args));
    const authBase = this.base || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
    this.auth = createAuthClient({
      baseURL: authBase,
      fetchOptions: { customFetchImpl: this.fetchImpl, credentials: 'include' },
    });
  }

  private async request<S extends z.ZodType>(
    method: string,
    path: string,
    schema: S,
    body?: unknown,
  ): Promise<z.output<S>> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.base}/api/v1${path}`, {
        method,
        credentials: 'include',
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
      });
    } catch (err) {
      throw new ApiError('INTERNAL', `Sin conexión con el servidor: ${(err as Error).message}`, 0);
    }
    const text = await res.text();
    const data: unknown = text ? safeJson(text) : undefined;
    if (!res.ok) {
      const parsed = ApiErrorSchema.safeParse(data);
      if (parsed.success) {
        const e = parsed.data.error;
        throw new ApiError(e.code, e.message, res.status, e.details);
      }
      throw new ApiError(res.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL', `Error ${res.status}`, res.status);
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) throw new ApiError('INTERNAL', `Respuesta fuera de contrato en ${path}`, res.status);
    return parsed.data;
  }

  private authError(error: { status?: number; message?: string; code?: string } | null): never {
    const status = error?.status ?? 500;
    const code =
      status === 401 || status === 403 ? 'UNAUTHORIZED' : status === 422 || status === 400 ? 'VALIDATION' : 'INTERNAL';
    throw new ApiError(code, error?.message ?? 'Error de autenticación', status, { authCode: error?.code });
  }

  // ---------- auth ----------
  async signUp(input: { email: string; password: string; displayName: string; city?: string }): Promise<Me> {
    const { error } = await this.auth.signUp.email({
      email: input.email,
      password: input.password,
      name: input.displayName,
    });
    if (error) this.authError(error);
    if (input.city !== undefined) return this.updateMe({ city: input.city });
    return this.requireMe();
  }

  async signIn(input: { email: string; password: string }): Promise<Me> {
    const { error } = await this.auth.signIn.email(input);
    if (error) this.authError(error);
    return this.requireMe();
  }

  async signOut(): Promise<void> {
    await this.auth.signOut();
  }

  async me(): Promise<Me | null> {
    try {
      return await this.request('GET', '/me', MeSchema);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  }

  private async requireMe(): Promise<Me> {
    const me = await this.me();
    if (!me) throw new ApiError('UNAUTHORIZED', 'No se ha podido iniciar sesión', 401);
    return me;
  }

  updateMe(input: MeUpdate) {
    return this.request('PATCH', '/me', MeSchema, input);
  }

  // ---------- tours ----------
  async listTours() {
    return (await this.request('GET', '/tours', ToursSchema)).tours;
  }
  createTour(input: TourCreate) {
    return this.request('POST', '/tours', TourSchema, input);
  }
  getTour(tourId: string) {
    return this.request('GET', `/tours/${enc(tourId)}`, TourDetailSchema);
  }
  updateTour(tourId: string, input: TourUpdate) {
    return this.request('PATCH', `/tours/${enc(tourId)}`, TourSchema, input);
  }
  async archiveTour(tourId: string) {
    await this.request('DELETE', `/tours/${enc(tourId)}`, Ignore);
  }
  async putGlossary(tourId: string, terms: GlossaryTermInput[]) {
    return (await this.request('PUT', `/tours/${enc(tourId)}/glossary`, TermsSchema, { terms })).terms;
  }
  cloneDemoTour() {
    return this.request('POST', '/tours/clone-demo', TourSchema);
  }

  // ---------- sesiones ----------
  createSession(tourId: string, input: SessionCreate) {
    return this.request('POST', `/tours/${enc(tourId)}/sessions`, SessionCreatedSchema, input);
  }
  startSession(sessionId: string) {
    return this.request('POST', `/sessions/${enc(sessionId)}/start`, SessionStartedSchema);
  }
  guideToken(sessionId: string) {
    return this.request('POST', `/sessions/${enc(sessionId)}/token/guide`, LiveKitCredentialsSchema);
  }
  async endSession(sessionId: string) {
    await this.request('POST', `/sessions/${enc(sessionId)}/end`, Ignore);
  }
  sessionSummary(sessionId: string) {
    return this.request('GET', `/sessions/${enc(sessionId)}/summary`, SessionSummarySchema);
  }

  // ---------- público ----------
  joinInfo(code: string) {
    return this.request('GET', `/join/${enc(code.trim().toUpperCase())}`, JoinInfoSchema);
  }
  listenerToken(code: string, input: ListenerTokenRequest) {
    return this.request('POST', `/join/${enc(code.trim().toUpperCase())}/token`, LiveKitCredentialsSchema, input);
  }
  projectorToken(sessionId: string, key: string) {
    return this.request('POST', `/sessions/${enc(sessionId)}/projector-token?k=${enc(key)}`, LiveKitCredentialsSchema);
  }
  async sendFeedback(sessionId: string, input: FeedbackCreate) {
    await this.request('POST', `/sessions/${enc(sessionId)}/feedback`, Ignore, input);
  }
}

const enc = encodeURIComponent;

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
