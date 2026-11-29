// Integración (plan B §B11), LiveKit de Docker y motores mock:
// - fallos inyectados: el flujo `es` cae sin arreglo (401) → se acaban los subtítulos en español, el resto sigue;
//   el flujo `en` cae con 503 → se reabre y siguen sus subtítulos; `status.alert = engine_error`.
// - reinicio del proceso: se mata el worker (SIGKILL), se arranca otro y un nuevo `start` recupera la sesión (A12).
import { type ChildProcess, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { IDENTITY, TRACK } from '@radioguia/contracts';
import { afterAll, describe, expect, it } from 'vitest';
import { createWorker, loadConfig, MockSttEngine, MockTtsEngine, type Worker } from '../../src/index';
import { fakeGuide, newSessionId, startRequest, TestListener, until } from './helpers';

const SECRET = 'integration-secret-0123456789';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const APP = fileURLToPath(new URL('../../', import.meta.url));
const TSX = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));

describe.skipIf(!process.env.LIVEKIT_IT)('resiliencia (motores mock)', () => {
  const cleanups: (() => Promise<void> | void)[] = [];
  afterAll(async () => {
    for (const c of cleanups.reverse()) await c();
  });

  it('cae el flujo es (401) y el en (503): español se para, en se reabre, fr sigue', { timeout: 120_000 }, async () => {
    const sessionId = newSessionId();
    const worker: Worker = createWorker({
      config: loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: SECRET, LOG_LEVEL: 'error' }),
      createCallback: () => ({ metrics: async () => true, summary: async () => true }),
      createEngines: () => ({
        stt: new MockSttEngine({
          faults: [
            { targetLang: null, atAudioMs: 12_000, code: '401', retryable: false },
            { targetLang: 'en', atAudioMs: 8_000, code: '503' },
          ],
        }),
        tts: new MockTtsEngine(),
      }),
    });
    cleanups.push(async () => {
      await worker.manager.shutdown('admin');
      await worker.app.close();
    });
    const l = new TestListener([TRACK.translated('fr')]);
    cleanups.push(() => l.leave());
    await l.join(sessionId, IDENTITY.listener('itresil00000001'), { role: 'listener', lang: 'fr' });
    await worker.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sessionId}/start`,
      headers: { authorization: `Bearer ${SECRET}` },
      payload: await startRequest(sessionId, { targetLangs: ['en', 'fr'] }),
    });
    await until(() => worker.manager.get(sessionId)?.state === 'live', 10_000, 'live');
    const guide = fakeGuide(sessionId);
    cleanups.push(() => {
      guide.kill();
    });
    const finals = (lang: string) => l.captions.filter((c) => c.lang === lang && c.kind === 'final');
    await until(() => l.statuses.some((s) => s.alert === 'engine_error'), 25_000, 'alert engine_error');
    await sleep(15_000);
    const esAt = finals('es').length;
    const enAt = finals('en').length;
    const frAt = finals('fr').length;
    await sleep(12_000);
    expect(esAt).toBeGreaterThanOrEqual(1); // hubo español antes de caer
    expect(finals('es').length).toBe(esAt); // y ya no hay más
    expect(finals('en').length).toBeGreaterThan(enAt); // en se reabrió y sigue
    expect(finals('fr').length).toBeGreaterThan(frAt); // fr no se enteró
    expect(l.statuses.at(-1)?.alert).toBe('engine_error'); // el es sigue caído
  });

  it('reinicio del proceso: otro worker y un nuevo start recuperan la sesión', { timeout: 120_000 }, async () => {
    const port = 8790 + Math.floor(Math.random() * 9);
    const url = `http://127.0.0.1:${port}`;
    const spawnWorker = (): ChildProcess =>
      spawn(process.execPath, [TSX, 'src/main.ts'], {
        cwd: APP,
        env: {
          ...process.env,
          PORT: String(port),
          HOST: '127.0.0.1',
          WORKER_SHARED_SECRET: SECRET,
          STT_ENGINE: 'mock',
          TTS_PROVIDER: 'mock',
          LOG_LEVEL: 'error',
          NODE_ENV: 'development',
        },
        stdio: 'ignore',
      });
    const healthy = async () => {
      try {
        return (await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(500) })).ok;
      } catch {
        return false;
      }
    };
    const sessionId = newSessionId();
    const body = JSON.stringify(await startRequest(sessionId, { targetLangs: ['en'] }));
    const start = () =>
      fetch(`${url}/v1/sessions/${sessionId}/start`, {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}`, 'content-type': 'application/json' },
        body,
      });

    let w1: ChildProcess | null = spawnWorker();
    cleanups.push(() => {
      w1?.kill('SIGKILL');
    });
    for (let i = 0; i < 60 && !(await healthy()); i++) await sleep(250);
    const l = new TestListener([TRACK.translated('en')]);
    cleanups.push(() => l.leave());
    await l.join(sessionId, IDENTITY.listener('itrestart000001'), { role: 'listener', lang: 'en' });
    expect((await start()).status).toBe(202);
    const guide = fakeGuide(sessionId);
    cleanups.push(() => {
      guide.kill();
    });
    await until(() => l.captions.some((c) => c.lang === 'en' && c.kind === 'final'), 25_000, '1.er final');

    // El proceso muere sin despedirse.
    w1.kill('SIGKILL');
    w1 = null;
    const killedAt = Date.now();
    for (let i = 0; i < 20 && (await healthy()); i++) await sleep(100);

    const w2 = spawnWorker();
    cleanups.push(() => {
      w2.kill('SIGKILL');
    });
    for (let i = 0; i < 60 && !(await healthy()); i++) await sleep(250);
    expect((await start()).status).toBe(202);
    await until(
      () => l.captions.some((c) => c.lang === 'en' && c.kind === 'final' && c.emittedAtMs > killedAt + 1000),
      40_000,
      'subtítulos del worker nuevo',
    );
    await until(() => l.statuses.some((s) => s.atMs > killedAt && s.state === 'live'), 5000, 'status live del nuevo');
    // Los seq siguen creciendo tras el reinicio: el almacén del cliente no descarta lo nuevo como repetido.
    const enFinals = l.captions.filter((c) => c.lang === 'en' && c.kind === 'final');
    const before = enFinals.filter((c) => c.emittedAtMs < killedAt).map((c) => c.seq);
    const after = enFinals.filter((c) => c.emittedAtMs > killedAt).map((c) => c.seq);
    expect(after.length).toBeGreaterThan(0);
    expect(Math.min(...after)).toBeGreaterThan(Math.max(...before));
  });
});
