// Integración (B24), LiveKit de Docker y motores mock: LiveKit saca al worker de la sala. Antes la sesión quedaba
// zombi: "live" fuera de la sala, gastando, y `start` (idempotente) no la recuperaba.
import { IDENTITY, roomName, TRACK } from '@radioguia/contracts';
import { RoomServiceClient } from 'livekit-server-sdk';
import { afterEach, describe, expect, it } from 'vitest';
import { createWorker, loadConfig, MockSttEngine, MockTtsEngine, type Worker } from '../../src/index';
import { fakeGuide, LIVEKIT_URL, newSessionId, startRequest, TestListener, until } from './helpers';

const SECRET = 'integration-secret-0123456789';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const svc = new RoomServiceClient(
  LIVEKIT_URL.replace(/^ws/, 'http'),
  process.env.LIVEKIT_API_KEY ?? 'devkey',
  process.env.LIVEKIT_API_SECRET ?? 'secret',
);

describe.skipIf(!process.env.LIVEKIT_IT)('el worker pierde la sala', () => {
  const cleanups: (() => Promise<void> | void)[] = [];
  afterEach(async () => {
    for (const c of cleanups.splice(0).reverse()) await c();
  });

  function newWorker(summaries: string[]): Worker {
    const worker = createWorker({
      config: loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: SECRET, LOG_LEVEL: 'fatal' }),
      createCallback: () => ({
        metrics: async () => true,
        summary: async (s) => {
          summaries.push(s.endedReason);
          return true;
        },
      }),
      createEngines: () => ({ stt: new MockSttEngine(), tts: new MockTtsEngine() }),
    });
    cleanups.push(async () => {
      await worker.manager.shutdown('admin');
      await worker.app.close();
    });
    return worker;
  }

  async function live(worker: Worker, sessionId: string): Promise<void> {
    const r = await worker.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sessionId}/start`,
      headers: { authorization: `Bearer ${SECRET}` },
      payload: await startRequest(sessionId, { targetLangs: ['en'] }),
    });
    expect(r.statusCode).toBe(202);
    await until(() => worker.manager.get(sessionId)?.state === 'live', 10_000, 'live');
  }

  const inRoom = async (id: string) =>
    (await svc.listParticipants(roomName(id))).filter((p) => p.identity === 'translator').length;

  it('expulsado: vuelve solo, sigue traduciendo y no da la visita por terminada', { timeout: 90_000 }, async () => {
    const id = newSessionId();
    const summaries: string[] = [];
    const worker = newWorker(summaries);
    const l = new TestListener([TRACK.translated('en')]);
    cleanups.push(() => l.leave());
    await l.join(id, IDENTITY.listener('rejoin000000001'), { role: 'listener', lang: 'en' });
    await live(worker, id);
    const guide = fakeGuide(id);
    cleanups.push(() => {
      guide.kill();
    });
    const finals = () => l.captions.filter((c) => c.lang === 'en' && c.kind === 'final').length;
    await until(() => finals() > 0, 30_000, 'primer subtítulo');
    const first = worker.manager.get(id);
    await svc.removeParticipant(roomName(id), 'translator');
    await until(
      () => worker.manager.get(id) !== first && worker.manager.get(id)?.state === 'live',
      15_000,
      'de vuelta',
    );
    expect(await inRoom(id)).toBe(1);
    const before = finals();
    await until(() => finals() > before, 30_000, 'subtítulos tras volver');
    expect(summaries).toEqual([]);
    expect(worker.manager.activeCount()).toBe(1);
  });

  it('expulsado en pausa: vuelve en pausa', { timeout: 40_000 }, async () => {
    const id = newSessionId();
    const worker = newWorker([]);
    await live(worker, id);
    const first = worker.manager.get(id);
    first?.pause();
    await svc.removeParticipant(roomName(id), 'translator');
    await until(() => worker.manager.get(id) !== first && worker.manager.get(id)?.state === 'paused', 15_000, 'pausa');
  });

  it('otro worker entra con su identidad: se aparta y no lo echa', { timeout: 60_000 }, async () => {
    const id = newSessionId();
    const a = newWorker([]);
    const b = newWorker([]);
    await live(a, id);
    await live(b, id);
    await until(() => a.manager.get(id)?.state === 'error', 10_000, 'el primero se aparta');
    await sleep(5000);
    expect(a.manager.activeCount()).toBe(0);
    expect(b.manager.get(id)?.state).toBe('live');
    expect(await inRoom(id)).toBe(1);
  });

  it('parar mientras espera para volver: no vuelve y manda el resumen', { timeout: 40_000 }, async () => {
    const id = newSessionId();
    const summaries: string[] = [];
    const worker = newWorker(summaries);
    await live(worker, id);
    await svc.removeParticipant(roomName(id), 'translator');
    await until(() => worker.manager.get(id)?.state === 'error', 5000, 'perdida');
    worker.manager.stop(id, 'guide_ended');
    await sleep(4000);
    expect(worker.manager.activeCount()).toBe(0);
    expect(summaries).toEqual(['guide_ended']);
  });

  it('la sala se borra: termina con su resumen', { timeout: 40_000 }, async () => {
    const id = newSessionId();
    const summaries: string[] = [];
    const worker = newWorker(summaries);
    await live(worker, id);
    await svc.deleteRoom(roomName(id));
    await until(() => summaries.length === 1, 15_000, 'resumen');
    expect(worker.manager.activeCount()).toBe(0);
  });
});
