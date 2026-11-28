import type { StartSessionRequest } from '@radioguia/contracts';
import { describe, expect, it, vi } from 'vitest';
import { buildServer, type TranslatorSession } from '../src/index';

const SECRET = 'test-secret';
const auth = { authorization: `Bearer ${SECRET}` };
const sid = 'a1b2c3d4e5f6';
const body: StartSessionRequest = {
  sessionId: sid,
  roomName: `rg_${sid}`,
  livekit: { serverUrl: 'ws://localhost:7880', token: 't' },
  sourceLang: 'es',
  targetLangs: ['en', 'fr', 'de'],
  glossary: [],
  tourContext: { title: 'Visita', description: '', city: 'Oviedo' },
  voices: {},
  engine: 'mock',
  ttsProvider: 'mock',
  limits: { maxDurationMin: 60, lazyTts: false, captionsOnly: false },
  isDemo: true,
  callback: { baseUrl: 'http://localhost:3000', token: 'cb' },
};

function setup() {
  const fake: TranslatorSession & { stopped: string[] } = {
    state: 'starting',
    stopped: [],
    start: vi.fn(async () => {
      fake.state = 'live';
    }),
    stop: vi.fn(async (reason: string) => {
      fake.stopped.push(reason);
      fake.state = 'ended';
    }),
    prewarm: vi.fn(async () => undefined),
    stats: () => null,
  };
  const createSession = vi.fn(() => fake);
  const { app } = buildServer({ secret: SECRET, version: 'test', createSession });
  return { app, fake, createSession };
}

describe('API interna del mock-translator (BRIEFING §6.3)', () => {
  it('/healthz es público', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, version: 'test', sessions: 0 });
  });

  it('el resto exige Bearer', async () => {
    const { app } = setup();
    for (const [method, url] of [
      ['GET', '/metrics'],
      ['POST', `/v1/sessions/${sid}/start`],
      ['POST', `/v1/sessions/${sid}/stop`],
      ['GET', `/v1/sessions/${sid}/stats`],
    ] as const) {
      expect((await app.inject({ method, url })).statusCode, url).toBe(401);
      expect((await app.inject({ method, url, headers: { authorization: 'Bearer otro' } })).statusCode, url).toBe(401);
    }
    expect((await app.inject({ method: 'GET', url: '/metrics', headers: auth })).statusCode).toBe(200);
  });

  it('start valida con StartSessionRequestSchema y es idempotente', async () => {
    const { app, createSession } = setup();
    const bad = await app.inject({
      method: 'POST',
      url: `/v1/sessions/${sid}/start`,
      headers: auth,
      payload: { ...body, sourceLang: 'en' },
    });
    expect(bad.statusCode).toBe(400);
    const r1 = await app.inject({ method: 'POST', url: `/v1/sessions/${sid}/start`, headers: auth, payload: body });
    expect(r1.statusCode).toBe(202);
    expect(r1.json()).toEqual({ state: 'starting' });
    const r2 = await app.inject({ method: 'POST', url: `/v1/sessions/${sid}/start`, headers: auth, payload: body });
    expect(r2.statusCode).toBe(202);
    expect(r2.json()).toEqual({ state: 'live' });
    expect(createSession).toHaveBeenCalledTimes(1);
    const other = await app.inject({
      method: 'POST',
      url: '/v1/sessions/zzzzzzzzzzzz/start',
      headers: auth,
      payload: body,
    });
    expect(other.statusCode).toBe(400);
  });

  it('stop, stats y prewarm', async () => {
    const { app, fake } = setup();
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/v1/sessions/${sid}/stop`,
          headers: auth,
          payload: { reason: 'admin' },
        })
      ).statusCode,
    ).toBe(404);
    await app.inject({ method: 'POST', url: `/v1/sessions/${sid}/start`, headers: auth, payload: body });
    expect((await app.inject({ method: 'GET', url: `/v1/sessions/${sid}/stats`, headers: auth })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/v1/sessions/${sid}/prewarm`, headers: auth })).statusCode).toBe(
      202,
    );
    const stop = await app.inject({
      method: 'POST',
      url: `/v1/sessions/${sid}/stop`,
      headers: auth,
      payload: { reason: 'guide_ended' },
    });
    expect(stop.statusCode).toBe(202);
    expect(stop.json()).toEqual({ state: 'ending' });
    expect(fake.stopped).toEqual(['guide_ended']);
  });
});
