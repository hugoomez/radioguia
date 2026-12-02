import type { StartSessionRequest, WorkerSummary } from '@radioguia/contracts';
import { StatusEventSchema } from '@radioguia/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorker, loadConfig, type SessionIo, type Worker } from '../src/index';

const SECRET = 'test-secret-0123456789';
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

let worker: Worker | null = null;
afterEach(async () => {
  await worker?.app.close();
  worker = null;
});

function setup(io?: Partial<SessionIo>, drainTimeoutMs?: number) {
  const summaries: WorkerSummary[] = [];
  const config = loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: SECRET, WORKER_VERSION: 'test' });
  const createIo = vi.fn(() => ({
    connect: async () => undefined,
    prewarm: async () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    drain: async () => undefined,
    disconnect: async () => undefined,
    ...io,
  }));
  worker = createWorker({
    config,
    createIo,
    createCallback: () => ({
      metrics: async () => true,
      summary: async (s) => {
        summaries.push(s);
        return true;
      },
    }),
    ...(drainTimeoutMs !== undefined ? { drainTimeoutMs } : {}),
  });
  return { ...worker, createIo, summaries };
}

const start = (w: Worker, payload: unknown = body, id = sid) =>
  w.app.inject({ method: 'POST', url: `/v1/sessions/${id}/start`, headers: auth, payload: payload as object });

describe('API interna del worker (BRIEFING §6.3)', () => {
  it('/healthz es público', async () => {
    const { app } = setup();
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, version: 'test', sessions: 0 });
    expect(res.json().tuning).toEqual({
      maxEndpointDelayMs: 1500,
      endpointLatencyLevel: 2,
      endpointSensitivity: 0.3,
      segmenter: { clauseMinChars: 40, maxChars: 120, silenceMs: 700 },
    });
  });

  it('401 sin Bearer o con Bearer incorrecto', async () => {
    const w = setup();
    for (const [method, url] of [
      ['GET', '/metrics'],
      ['POST', `/v1/sessions/${sid}/start`],
      ['POST', `/v1/sessions/${sid}/stop`],
      ['GET', `/v1/sessions/${sid}/stats`],
      ['POST', `/v1/sessions/${sid}/prewarm`],
    ] as const) {
      const none = await w.app.inject({ method, url });
      expect(none.statusCode, url).toBe(401);
      expect(none.json().error.code).toBe('UNAUTHORIZED');
      expect((await w.app.inject({ method, url, headers: { authorization: 'Bearer otro' } })).statusCode, url).toBe(
        401,
      );
      expect((await w.app.inject({ method, url, headers: { authorization: SECRET } })).statusCode, url).toBe(401);
    }
  });

  it('400 con cuerpo inválido', async () => {
    const w = setup();
    const bad = await start(w, { ...body, sourceLang: 'en' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION');
    expect((await start(w, { ...body, targetLangs: [] })).statusCode).toBe(400);
    expect((await start(w, { nada: true })).statusCode).toBe(400);
    // sessionId de la ruta distinto del cuerpo, o con formato inválido
    expect((await start(w, body, 'zzzzzzzzzzzz')).statusCode).toBe(400);
    expect((await start(w, body, 'NO-VALIDO')).statusCode).toBe(400);
    const badStop = await w.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sid}/stop`,
      headers: auth,
      payload: { reason: 'porque' },
    });
    expect(badStop.statusCode).toBe(400);
    expect(w.manager.activeCount()).toBe(0);
  });

  it('start ×2 → una sesión (idempotente)', async () => {
    const w = setup();
    const r1 = await start(w);
    expect(r1.statusCode).toBe(202);
    expect(r1.json()).toEqual({ state: 'starting' });
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('live'));
    const r2 = await start(w);
    expect(r2.statusCode).toBe(202);
    expect(r2.json()).toEqual({ state: 'live' });
    expect(w.createIo).toHaveBeenCalledTimes(1);
    expect(w.manager.activeCount()).toBe(1);
    expect((await w.app.inject({ method: 'GET', url: '/healthz' })).json().sessions).toBe(1);
  });

  it('stop de sesión inexistente → 404', async () => {
    const w = setup();
    const res = await w.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sid}/stop`,
      headers: auth,
      payload: { reason: 'admin' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('stop vacía colas, termina la sesión y envía el resumen', async () => {
    const drain = vi.fn(async () => undefined);
    const disconnect = vi.fn(async () => undefined);
    const w = setup({ drain, disconnect });
    await start(w);
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('live'));
    const res = await w.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sid}/stop`,
      headers: auth,
      payload: { reason: 'guide_ended' },
    });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toEqual({ state: 'ending' });
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('ended'));
    await vi.waitFor(() => expect(w.summaries).toHaveLength(1));
    expect(drain).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(w.summaries).toHaveLength(1);
    expect(w.summaries[0]).toMatchObject({ sessionId: sid, endedReason: 'guide_ended' });
    expect(Object.keys(w.summaries[0]?.langs ?? {})).toEqual(['en', 'fr', 'de']);
    // tras terminar, un nuevo start crea otra sesión (recuperación)
    expect((await start(w)).json()).toEqual({ state: 'starting' });
    expect(w.createIo).toHaveBeenCalledTimes(2);
  });

  it('stop no espera más del plazo de vaciado', async () => {
    const w = setup({ drain: () => new Promise(() => undefined) }, 50);
    await start(w);
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('live'));
    const t0 = Date.now();
    await w.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sid}/stop`,
      headers: auth,
      payload: { reason: 'admin' },
    });
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('ended'));
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('stats devuelve un StatusEvent válido y prewarm 202', async () => {
    const prewarm = vi.fn(async () => undefined);
    const w = setup({ prewarm });
    expect((await w.app.inject({ method: 'GET', url: `/v1/sessions/${sid}/stats`, headers: auth })).statusCode).toBe(
      404,
    );
    await start(w);
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('live'));
    const stats = await w.app.inject({ method: 'GET', url: `/v1/sessions/${sid}/stats`, headers: auth });
    expect(stats.statusCode).toBe(200);
    const status = StatusEventSchema.parse(stats.json());
    expect(status.state).toBe('live');
    expect(Object.keys(status.langs)).toEqual(['en', 'fr', 'de']);
    const pw = await w.app.inject({ method: 'POST', url: `/v1/sessions/${sid}/prewarm`, headers: auth });
    expect(pw.statusCode).toBe(202);
    expect(prewarm).toHaveBeenCalledTimes(1);
  });

  it('si connect falla, la sesión pasa a error y un nuevo start la recupera', async () => {
    let fail = true;
    const w = setup({
      connect: async () => {
        if (fail) throw new Error('sin sala');
      },
    });
    await start(w);
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('error'));
    await vi.waitFor(() => expect(w.summaries[0]?.endedReason).toBe('error'));
    fail = false;
    expect((await start(w)).json()).toEqual({ state: 'starting' });
    await vi.waitFor(() => expect(w.manager.get(sid)?.state).toBe('live'));
  });

  it('/metrics expone rg_lag_ms y el resto de métricas de §8.8', async () => {
    const w = setup();
    w.metrics.lagMs.observe({ lang: 'en' }, 1800);
    const res = await w.app.inject({ method: 'GET', url: '/metrics', headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    for (const name of [
      'rg_lag_ms',
      'rg_queue_ms',
      'rg_tts_ttfb_ms',
      'rg_stt_token_latency_ms',
      'rg_segments_total',
      'rg_segments_skipped_total',
      'rg_speed',
      'rg_listeners',
      'rg_engine_errors_total',
      'rg_cost_usd_total',
    ]) {
      expect(res.body).toContain(`# TYPE ${name} `);
    }
    expect(res.body).toContain('rg_lag_ms_bucket{le="2000",lang="en"} 1');
  });

  it('shutdown termina todas las sesiones y rechaza nuevos start', async () => {
    const w = setup();
    await start(w);
    await start(w, { ...body, sessionId: 'bbbbbbbbbbbb' }, 'bbbbbbbbbbbb');
    await vi.waitFor(() => expect(w.manager.activeCount()).toBe(2));
    await w.manager.shutdown();
    expect(w.manager.activeCount()).toBe(0);
    expect(w.summaries.map((s) => s.endedReason)).toEqual(['admin', 'admin']);
    expect((await start(w, { ...body, sessionId: 'cccccccccccc' }, 'cccccccccccc')).statusCode).toBe(503);
  });
});
