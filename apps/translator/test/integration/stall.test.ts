// Integración (B25), LiveKit de Docker y motores mock: si el bucle de eventos del worker se para (CPU de Fly, GC), la
// voz traducida no debe cortarse. En producción (3/12) hubo paradas de hasta 1,2 s con solo 100 ms de audio por delante.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { IDENTITY, TRACK } from '@radioguia/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { createWorker, loadConfig, MockSttEngine, MockTtsEngine } from '../../src/index';
import { fakeGuide, newSessionId, startRequest, until } from './helpers';

const TSX = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));
const PROBE = fileURLToPath(new URL('./listener-probe.ts', import.meta.url));

const SECRET = 'integration-secret-0123456789';
const block = (ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // bucle de eventos parado a propósito
  }
};

describe.skipIf(!process.env.LIVEKIT_IT)('voz traducida con el worker atascado', () => {
  const cleanups: (() => Promise<void> | void)[] = [];
  afterEach(async () => {
    for (const c of cleanups.splice(0).reverse()) await c();
  });

  it('paradas de 400 ms mientras suena no abren huecos en la voz', { timeout: 90_000 }, async () => {
    const id = newSessionId();
    const worker = createWorker({
      config: loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: SECRET, LOG_LEVEL: 'fatal' }),
      createCallback: () => ({ metrics: async () => true, summary: async () => true }),
      createEngines: () => ({ stt: new MockSttEngine(), tts: new MockTtsEngine() }),
    });
    cleanups.push(async () => {
      await worker.manager.shutdown('admin');
      await worker.app.close();
    });
    const loud: number[] = [];
    const probe = spawn(
      process.execPath,
      [TSX, PROBE, id, TRACK.translated('en'), IDENTITY.listener('stall0000000001')],
      {
        env: process.env,
        stdio: ['pipe', 'pipe', 'ignore'],
      },
    );
    probe.stdout.on('data', (d: Buffer) => {
      for (const x of d.toString().split(/\r?\n/)) if (x) loud.push(Number(x));
    });
    cleanups.push(() => {
      probe.kill();
    });
    await worker.app.inject({
      method: 'POST',
      url: `/v1/sessions/${id}/start`,
      headers: { authorization: `Bearer ${SECRET}` },
      payload: await startRequest(id, { targetLangs: ['en'] }),
    });
    await until(() => worker.manager.get(id)?.state === 'live', 10_000, 'live');
    const guide = fakeGuide(id);
    cleanups.push(() => {
      guide.kill();
    });
    await until(() => loud.length > 40, 40_000, 'voz');
    const from = Date.now();
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 700));
      block(400);
    }
    await new Promise((r) => setTimeout(r, 2500));
    // Huecos dentro de la voz, con el reloj del oyente: separaciones de 150–1 000 ms (más largas son pausas entre frases).
    const t = loud.filter((x) => x >= from);
    const gaps = t
      .slice(1)
      .map((x, i) => x - (t[i] ?? x))
      .filter((g) => g > 150 && g < 1000);
    expect(gaps).toEqual([]);
  });
});
