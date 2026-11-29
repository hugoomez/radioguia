import {
  ApiError,
  GlossaryTermSchema,
  JoinInfoSchema,
  LiveKitCredentialsSchema,
  MeSchema,
  SessionCreatedSchema,
  SessionStartedSchema,
  SessionSummarySchema,
  TourDetailSchema,
  TourSchema,
} from '@radioguia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getApiClient, HttpApiClient, MockApiClient, resetApiClientForTests } from './api-client';

let api: MockApiClient;
beforeEach(() => {
  api = new MockApiClient({ persist: false, appUrl: 'http://localhost:3000' });
});

const anonId = 'abcdef0123456789';

describe('MockApiClient', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetApiClientForTests();
  });

  it('getApiClient: simulado con NEXT_PUBLIC_MOCK_API=1 y HTTP si no', () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK_API', '1');
    resetApiClientForTests();
    expect(getApiClient()).toBeInstanceOf(MockApiClient);
    vi.stubEnv('NEXT_PUBLIC_MOCK_API', '0');
    resetApiClientForTests();
    expect(getApiClient()).toBeInstanceOf(HttpApiClient);
  });

  it('auth: me, signOut, signIn, signUp, updateMe', async () => {
    MeSchema.parse(await api.me());
    await api.signOut();
    expect(await api.me()).toBeNull();
    await expect(api.listTours()).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    await expect(api.signIn({ email: 'demo@radioguia.test', password: 'x' })).rejects.toBeInstanceOf(ApiError);
    MeSchema.parse(await api.signIn({ email: 'demo@radioguia.test', password: 'contraseña-demo' }));
    const me = await api.signUp({ email: 'ana@example.com', password: 'contraseña', displayName: 'Ana' });
    expect(MeSchema.parse(me).city).toBe('Oviedo');
    expect((await api.updateMe({ city: 'Gijón' })).city).toBe('Gijón');
    await expect(api.updateMe({ displayName: '' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('tours y glosario', async () => {
    const tours = await api.listTours();
    expect(tours).toHaveLength(1);
    for (const t of tours) TourSchema.parse(t);
    const detail = TourDetailSchema.parse(await api.getTour(tours[0]?.id ?? ''));
    expect(detail.glossary).toHaveLength(23);

    const created = TourSchema.parse(await api.createTour({ title: 'Oviedo antiguo', targetLangs: ['en'] }));
    expect(created.status).toBe('draft');
    await expect(api.createTour({ title: 'Ov', targetLangs: [] })).rejects.toMatchObject({ code: 'VALIDATION' });
    TourSchema.parse(await api.updateTour(created.id, { description: 'Cimadevilla y El Fontán' }));
    const terms = await api.putGlossary(created.id, [{ term: 'Cimadevilla', kind: 'place' }]);
    for (const t of terms) GlossaryTermSchema.parse(t);
    await expect(api.putGlossary(created.id, [{ term: 'Fontán' }, { term: 'fontan' }])).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await api.archiveTour(created.id);
    await expect(api.getTour(created.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const clone = TourSchema.parse(await api.cloneDemoTour());
    expect(clone.glossaryCount).toBe(23);
  });

  it('sesiones: crear, arrancar, token del guía, resumen y fin', async () => {
    const [tour] = await api.listTours();
    const created = SessionCreatedSchema.parse(await api.createSession(tour?.id ?? '', {}));
    expect(created.state).toBe('scheduled');
    await expect(api.listenerToken(created.joinCode, { anonId, lang: 'en' })).rejects.toMatchObject({
      code: 'SESSION_NOT_LIVE',
    });
    SessionStartedSchema.parse(await api.startSession(created.sessionId));
    LiveKitCredentialsSchema.parse(await api.guideToken(created.sessionId));
    LiveKitCredentialsSchema.parse(await api.listenerToken(created.joinCode.toLowerCase(), { anonId, lang: 'en' }));
    SessionSummarySchema.parse(await api.sessionSummary(created.sessionId));
    await api.endSession(created.sessionId);
    await expect(api.startSession(created.sessionId)).rejects.toMatchObject({ code: 'SESSION_NOT_STARTABLE' });
    const demo = SessionCreatedSchema.parse(
      await api.createSession(tour?.id ?? '', { isDemo: true, customJoinCode: 'OVIEDO' }),
    );
    expect(demo.joinCode).toBe('OVIEDO');
  });

  it('público: joinInfo de OVIEDO, token de oyente, proyector y feedback', async () => {
    const info = JoinInfoSchema.parse(await api.joinInfo(' oviedo '));
    expect(info.langs).toEqual(['es', 'en', 'fr', 'de']);
    expect(info.state).toBe('live');
    LiveKitCredentialsSchema.parse(await api.listenerToken('OVIEDO', { anonId, lang: 'de' }));
    await expect(api.joinInfo('ZZZZZZ')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    LiveKitCredentialsSchema.parse(await api.projectorToken(info.sessionId, 'mock-projector-key'));
    await expect(api.projectorToken(info.sessionId, 'mala')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(api.sendFeedback(info.sessionId, { lang: 'en', rating: 5 })).resolves.toBeUndefined();
    await expect(api.sendFeedback(info.sessionId, { lang: 'en', rating: 9 })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
