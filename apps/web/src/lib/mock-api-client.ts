// MockApiClient: implementación en memoria de ApiClient (00-COMMON K04). Persiste en localStorage en el navegador.
// Cada respuesta se valida con su esquema antes de devolverse, igual que hará la API real.
import {
  type ApiClient,
  ApiError,
  FeedbackCreateSchema,
  type GlossaryTerm,
  GlossaryTermInputSchema,
  GlossaryTermSchema,
  JoinInfoSchema,
  LIMITS,
  ListenerTokenRequestSchema,
  type LiveKitCredentials,
  LiveKitCredentialsSchema,
  type Me,
  MeSchema,
  MeUpdateSchema,
  SessionCreatedSchema,
  SessionCreateSchema,
  SessionStartedSchema,
  type SessionStateValue,
  SessionSummarySchema,
  type Tour,
  TourCreateSchema,
  TourDetailSchema,
  TourSchema,
  TourUpdateSchema,
} from '@radioguia/contracts';
import { z } from 'zod';
import {
  DEMO_TOUR,
  MOCK_APP_URL,
  MOCK_DEMO_TOUR_ID,
  MOCK_JOIN_CODE,
  MOCK_ME,
  MOCK_NOW,
  MOCK_PROJECTOR_KEY,
  MOCK_SESSION_ID,
  mockSummary,
  OVIEDO_GLOSSARY,
} from './mock-data';

const STORAGE_KEY = 'radioguia.mock-api.v1';

interface MockSession {
  sessionId: string;
  tourId: string;
  joinCode: string;
  state: SessionStateValue;
  projectorKey: string;
}
interface MockState {
  signedIn: boolean;
  me: Me;
  tours: Tour[];
  glossary: Record<string, GlossaryTerm[]>;
  sessions: MockSession[];
  feedback: { sessionId: string; lang: string; rating: number; comment?: string }[];
  seq: number;
}

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function initialState(): MockState {
  const glossary = OVIEDO_GLOSSARY.map((t, i) =>
    GlossaryTermSchema.parse({ ...t, id: `term${String(i + 1).padStart(8, '0')}` }),
  );
  const tour = TourSchema.parse({
    ...DEMO_TOUR,
    id: MOCK_DEMO_TOUR_ID,
    status: 'ready',
    glossaryCount: glossary.length,
    lastSessionAt: MOCK_NOW,
    createdAt: MOCK_NOW,
    updatedAt: MOCK_NOW,
  });
  return {
    signedIn: true,
    me: MOCK_ME,
    tours: [tour],
    glossary: { [tour.id]: glossary },
    sessions: [
      {
        sessionId: MOCK_SESSION_ID,
        tourId: tour.id,
        joinCode: MOCK_JOIN_CODE,
        state: 'live',
        projectorKey: MOCK_PROJECTOR_KEY,
      },
    ],
    feedback: [],
    seq: 1,
  };
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

function validation(error: z.ZodError): ApiError {
  return new ApiError('VALIDATION', 'Revisa los campos marcados', 400, z.flattenError(error));
}

export interface MockApiClientOptions {
  /** Usa localStorage si existe (navegador). Por defecto true. */
  persist?: boolean;
  appUrl?: string;
  /** Reloj inyectable para tests. */
  now?: () => Date;
}

export class MockApiClient implements ApiClient {
  private state: MockState;
  private readonly persist: boolean;
  private readonly appUrl: string;
  private readonly now: () => Date;

  constructor(opts: MockApiClientOptions = {}) {
    this.persist = (opts.persist ?? true) && typeof window !== 'undefined' && 'localStorage' in window;
    this.appUrl = opts.appUrl ?? (typeof window !== 'undefined' ? window.location.origin : MOCK_APP_URL);
    this.now = opts.now ?? (() => new Date());
    this.state = this.load();
  }

  /** Vuelve al estado inicial (usuario demo, tour de Oviedo y sesión OVIEDO en directo). */
  reset(): void {
    this.state = initialState();
    this.save();
  }

  private load(): MockState {
    if (this.persist) {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw) as MockState;
      } catch {
        // estado corrupto: se vuelve al inicial
      }
    }
    return initialState();
  }

  private save(): void {
    if (this.persist) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
  }

  private id(len = 12): string {
    this.state.seq += 1;
    let n = this.state.seq * 7919 + Date.now();
    let out = '';
    for (let i = 0; i < len; i++) {
      out += ID_ALPHABET[n % ID_ALPHABET.length];
      n = Math.floor(n / ID_ALPHABET.length) + (i + 1) * 31;
    }
    return out;
  }

  private iso(): string {
    return this.now().toISOString();
  }

  private requireUser(): Me {
    if (!this.state.signedIn) throw new ApiError('UNAUTHORIZED', 'Inicia sesión para continuar', 401);
    return this.state.me;
  }

  private findTour(tourId: string): Tour {
    this.requireUser();
    const tour = this.state.tours.find((t) => t.id === tourId && t.status !== 'archived');
    if (!tour) throw new ApiError('NOT_FOUND', 'No encontramos este tour', 404);
    return tour;
  }

  private findSession(sessionId: string): MockSession {
    const s = this.state.sessions.find((x) => x.sessionId === sessionId);
    if (!s) throw new ApiError('NOT_FOUND', 'No encontramos esta sesión', 404);
    return s;
  }

  private credentials(sessionId: string, identity: string): LiveKitCredentials {
    return LiveKitCredentialsSchema.parse({
      serverUrl: 'ws://localhost:7880',
      token: `mock.${identity}.${sessionId}`,
      roomName: `rg_${sessionId}`,
      identity,
      expiresAt: new Date(this.now().getTime() + 4 * 3600_000).toISOString(),
    });
  }

  // ---------- auth ----------
  async signUp(input: { email: string; password: string; displayName: string; city?: string }) {
    if (input.password.length < 8) throw new ApiError('VALIDATION', 'La contraseña necesita 8 caracteres', 400);
    this.state.me = MeSchema.parse({
      ...MOCK_ME,
      userId: this.id(),
      email: input.email,
      displayName: input.displayName,
      city: input.city ?? 'Oviedo',
      tipUrl: null,
      reviewUrl: null,
      plan: 'guia',
      usage: { ...MOCK_ME.usage, translationMinutes: 0 },
    });
    this.state.signedIn = true;
    this.save();
    return this.state.me;
  }

  async signIn(input: { email: string; password: string }) {
    if (!input.email.includes('@') || input.password.length < 8) {
      throw new ApiError('UNAUTHORIZED', 'Email o contraseña incorrectos', 401);
    }
    this.state.signedIn = true;
    this.save();
    return MeSchema.parse(this.state.me);
  }

  async signOut() {
    this.state.signedIn = false;
    this.save();
  }

  async me() {
    return this.state.signedIn ? MeSchema.parse(this.state.me) : null;
  }

  async updateMe(input: z.input<typeof MeUpdateSchema>) {
    this.requireUser();
    const parsed = MeUpdateSchema.safeParse(input);
    if (!parsed.success) throw validation(parsed.error);
    this.state.me = MeSchema.parse({ ...this.state.me, ...parsed.data });
    this.save();
    return this.state.me;
  }

  // ---------- tours ----------
  async listTours() {
    this.requireUser();
    return this.state.tours.filter((t) => t.status !== 'archived').map((t) => TourSchema.parse(t));
  }

  async createTour(input: z.input<typeof TourCreateSchema>) {
    this.requireUser();
    const parsed = TourCreateSchema.safeParse(input);
    if (!parsed.success) throw validation(parsed.error);
    const at = this.iso();
    const tour = TourSchema.parse({
      ...parsed.data,
      id: this.id(),
      status: 'draft',
      glossaryCount: 0,
      lastSessionAt: null,
      createdAt: at,
      updatedAt: at,
    });
    this.state.tours.push(tour);
    this.state.glossary[tour.id] = [];
    this.save();
    return tour;
  }

  async getTour(tourId: string) {
    const tour = this.findTour(tourId);
    return TourDetailSchema.parse({ ...tour, glossary: this.state.glossary[tourId] ?? [] });
  }

  async updateTour(tourId: string, input: z.input<typeof TourUpdateSchema>) {
    const tour = this.findTour(tourId);
    const parsed = TourUpdateSchema.safeParse(input);
    if (!parsed.success) throw validation(parsed.error);
    const defined = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
    const next = TourSchema.parse({ ...tour, ...defined, updatedAt: this.iso() });
    this.state.tours = this.state.tours.map((t) => (t.id === tourId ? next : t));
    this.save();
    return next;
  }

  async archiveTour(tourId: string) {
    await this.updateTour(tourId, { status: 'archived' });
  }

  async putGlossary(tourId: string, terms: z.input<typeof GlossaryTermInputSchema>[]) {
    const tour = this.findTour(tourId);
    if (terms.length > LIMITS.maxGlossaryTerms) {
      throw new ApiError('VALIDATION', `Máximo ${LIMITS.maxGlossaryTerms} términos por tour`, 400);
    }
    const parsed = z.array(GlossaryTermInputSchema).safeParse(terms);
    if (!parsed.success) throw validation(parsed.error);
    const seen = new Set<string>();
    for (const t of parsed.data) {
      const key = norm(t.term);
      if (seen.has(key)) throw new ApiError('VALIDATION', `Término repetido: ${t.term}`, 400, { term: t.term });
      seen.add(key);
    }
    const saved = parsed.data.map((t) => GlossaryTermSchema.parse({ ...t, id: this.id() }));
    this.state.glossary[tourId] = saved;
    this.state.tours = this.state.tours.map((t) =>
      t.id === tour.id ? { ...t, glossaryCount: saved.length, updatedAt: this.iso() } : t,
    );
    this.save();
    return saved;
  }

  async cloneDemoTour() {
    const tour = await this.createTour({ ...DEMO_TOUR });
    await this.putGlossary(tour.id, OVIEDO_GLOSSARY);
    return this.updateTour(tour.id, { status: 'ready' });
  }

  // ---------- sesiones ----------
  async createSession(tourId: string, input: z.input<typeof SessionCreateSchema>) {
    this.findTour(tourId);
    const parsed = SessionCreateSchema.safeParse(input);
    if (!parsed.success) throw validation(parsed.error);
    const active = new Set(
      this.state.sessions.filter((s) => s.state !== 'ended' && s.state !== 'failed').map((s) => s.joinCode),
    );
    let joinCode = parsed.data.customJoinCode;
    if (joinCode && active.has(joinCode)) {
      // En el mock, el código elegido se libera cerrando la sesión anterior que lo usaba.
      for (const s of this.state.sessions) if (s.joinCode === joinCode) s.state = 'ended';
    }
    while (!joinCode || (active.has(joinCode) && !parsed.data.customJoinCode)) {
      joinCode = Array.from({ length: 6 }, (_, i) => CODE_ALPHABET[(this.state.seq * 13 + i * 7) % 31]).join('');
      this.state.seq += 1;
    }
    const session: MockSession = {
      sessionId: this.id(),
      tourId,
      joinCode,
      state: 'scheduled',
      projectorKey: this.id(32),
    };
    this.state.sessions.push(session);
    this.save();
    return SessionCreatedSchema.parse({
      sessionId: session.sessionId,
      joinCode,
      joinUrl: `${this.appUrl}/l/${joinCode}`,
      projectorUrl: `${this.appUrl}/p/${session.sessionId}?k=${session.projectorKey}`,
      qrSvgUrl: `${this.appUrl}/api/v1/qr/${joinCode}.svg`,
      state: session.state,
    });
  }

  async startSession(sessionId: string) {
    const me = this.requireUser();
    const s = this.findSession(sessionId);
    if (s.state === 'ended' || s.state === 'failed') {
      throw new ApiError('SESSION_NOT_STARTABLE', 'Esta sesión ya ha terminado', 409);
    }
    s.state = 'live';
    this.save();
    return SessionStartedSchema.parse({ state: s.state, guide: this.credentials(sessionId, `guide_${me.userId}`) });
  }

  async guideToken(sessionId: string) {
    const me = this.requireUser();
    const s = this.findSession(sessionId);
    if (s.state === 'ended') throw new ApiError('SESSION_NOT_LIVE', 'La sesión ha terminado', 409);
    return this.credentials(sessionId, `guide_${me.userId}`);
  }

  async endSession(sessionId: string) {
    this.requireUser();
    this.findSession(sessionId).state = 'ended';
    this.save();
  }

  async sessionSummary(sessionId: string) {
    this.requireUser();
    const s = this.findSession(sessionId);
    const tour = this.state.tours.find((t) => t.id === s.tourId);
    return SessionSummarySchema.parse(mockSummary(sessionId, tour?.title ?? DEMO_TOUR.title));
  }

  // ---------- público ----------
  async joinInfo(code: string) {
    const joinCode = code.trim().toUpperCase();
    const s = [...this.state.sessions].reverse().find((x) => x.joinCode === joinCode);
    if (!s) throw new ApiError('NOT_FOUND', 'No encontramos este tour', 404);
    const tour = this.state.tours.find((t) => t.id === s.tourId);
    return JoinInfoSchema.parse({
      sessionId: s.sessionId,
      joinCode: s.joinCode,
      state: s.state,
      tour: {
        title: tour?.title ?? DEMO_TOUR.title,
        city: tour?.city ?? 'Oviedo',
        guideName: this.state.me.displayName,
      },
      langs: ['es', ...(tour?.targetLangs ?? DEMO_TOUR.targetLangs)],
      tipUrl: this.state.me.tipUrl,
      reviewUrl: this.state.me.reviewUrl,
    });
  }

  async listenerToken(code: string, input: z.input<typeof ListenerTokenRequestSchema>) {
    const info = await this.joinInfo(code);
    const parsed = ListenerTokenRequestSchema.safeParse(input);
    if (!parsed.success) throw validation(parsed.error);
    if (info.state !== 'live' && info.state !== 'paused') {
      throw new ApiError('SESSION_NOT_LIVE', 'El tour todavía no ha empezado', 409);
    }
    return this.credentials(info.sessionId, `listener_${parsed.data.anonId}`);
  }

  async projectorToken(sessionId: string, key: string) {
    const s = this.findSession(sessionId);
    if (key !== s.projectorKey) throw new ApiError('FORBIDDEN', 'Clave de proyector no válida', 403);
    return this.credentials(sessionId, `projector_${this.id(8)}`);
  }

  async sendFeedback(sessionId: string, input: z.input<typeof FeedbackCreateSchema>) {
    this.findSession(sessionId);
    const parsed = FeedbackCreateSchema.safeParse(input);
    if (!parsed.success) throw validation(parsed.error);
    this.state.feedback.push({ sessionId, ...parsed.data });
    this.save();
  }
}
