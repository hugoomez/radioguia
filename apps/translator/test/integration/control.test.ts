// Integración (plan B §B10), motores mock y LiveKit de Docker:
// - un oyente que llega tarde pide backfill tras perder ≥ 5 segmentos y los recibe en orden;
// - rg.ping da la hora del worker;
// - `pause` del guía corta tr-en en < 500 ms (y el estado pasa a paused); `resume` vuelve a live;
// - un flag de un oyente sube status.flagsTotal.
import type { ChildProcess } from 'node:child_process';
import { Room } from '@livekit/rtc-node';
import {
  BackfillResponseSchema,
  type CaptionEvent,
  encodeMessage,
  IDENTITY,
  PingResponseSchema,
  RPC,
  roomName,
  TOPIC,
  TRACK,
} from '@radioguia/contracts';
import { afterAll, describe, expect, it } from 'vitest';
import { createWorker, loadConfig, type Worker } from '../../src/index';
import { fakeGuide, LIVEKIT_URL, newSessionId, startRequest, TestListener, token, until } from './helpers';

const SECRET = 'integration-secret-0123456789';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!process.env.LIVEKIT_IT)('control, flags y RPC (motores mock)', () => {
  let worker: Worker | null = null;
  let guide: ChildProcess | null = null;
  const first = new TestListener([TRACK.translated('en')]);
  const late = new TestListener([]);
  const control = new Room();

  afterAll(async () => {
    guide?.kill();
    await Promise.all([first.leave(), late.leave(), control.disconnect().catch(() => undefined)]);
    await worker?.manager.shutdown('admin');
    await worker?.app.close();
  });

  it('backfill, ping, pause < 500 ms, resume y flags', { timeout: 120_000 }, async () => {
    const sessionId = newSessionId();
    worker = createWorker({
      config: loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: SECRET, LOG_LEVEL: 'warn' }),
      createCallback: () => ({ metrics: async () => true, summary: async () => true }),
    });
    await first.join(sessionId, IDENTITY.listener('itfirst00000001'), { role: 'listener', lang: 'en' });
    const res = await worker.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sessionId}/start`,
      headers: { authorization: `Bearer ${SECRET}` },
      payload: await startRequest(sessionId, { targetLangs: ['en'] }),
    });
    expect(res.statusCode).toBe(202);
    const w = worker;
    await until(() => w.manager.get(sessionId)?.state === 'live', 10_000, 'sesión live');
    guide = fakeGuide(sessionId);

    // 1. El primer oyente ve ≥ 7 finales en inglés.
    const finals = () => first.captions.filter((c) => c.lang === 'en' && c.kind === 'final');
    await until(() => finals().length >= 7, 45_000, '7 finales en inglés');

    // 2. Un oyente que solo vio el primero pide backfill: recibe los siguientes, en orden.
    await late.join(sessionId, IDENTITY.listener('itlate000000001'), { role: 'listener', lang: 'en' });
    const seen = finals().map((c) => c.seq);
    const sinceSeq = seen[0] ?? 0;
    const raw = await late.room.localParticipant?.performRpc({
      destinationIdentity: IDENTITY.translator,
      method: RPC.backfill,
      payload: JSON.stringify({ lang: 'en', sinceSeq }),
      responseTimeout: 3000,
    });
    const back = BackfillResponseSchema.parse(JSON.parse(raw ?? '{}')).captions;
    const backSeqs = back.map((c: CaptionEvent) => c.seq);
    expect(backSeqs.length).toBeGreaterThanOrEqual(5);
    expect(backSeqs).toEqual([...backSeqs].sort((a, b) => a - b));
    expect(backSeqs.every((s) => s > sinceSeq)).toBe(true);
    for (const s of seen.slice(1)) expect(backSeqs).toContain(s);
    expect(back.every((c) => c.lang === 'en' && c.kind === 'final')).toBe(true);
    // Los del ring son los mismos que se publicaron (con su audio).
    const byseq = new Map(finals().map((c) => [c.seq, c]));
    for (const c of back) if (byseq.has(c.seq)) expect(c.text).toBe(byseq.get(c.seq)?.text);

    // 3. rg.ping.
    const t0 = Date.now();
    const pong = PingResponseSchema.parse(
      JSON.parse(
        (await late.room.localParticipant?.performRpc({
          destinationIdentity: IDENTITY.translator,
          method: RPC.ping,
          payload: '{}',
          responseTimeout: 3000,
        })) ?? '{}',
      ),
    );
    expect(Math.abs(pong.workerNowMs - t0)).toBeLessThan(1500);

    // 4. pause del guía mientras suena tr-en: tiene que callarse en < 500 ms.
    const at = new (await import('livekit-server-sdk')).AccessToken('devkey', 'secret', {
      identity: IDENTITY.guide('itcontrol'),
      ttl: '10m',
      attributes: { role: 'guide' },
    });
    at.addGrant({
      roomJoin: true,
      room: roomName(sessionId),
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    await control.connect(LIVEKIT_URL, await at.toJwt(), { autoSubscribe: false, dynacast: false });
    // Un mensaje de datos de alguien a quien el worker aún no ha visto entrar llega sin remitente y se descarta
    // (rtc-node lo busca por identidad). Un guía real lleva tiempo conectado; aquí se espera a que se propague.
    await until(() => first.room.remoteParticipants.has(IDENTITY.guide('itcontrol')), 5000, 'control visible');
    await sleep(500);
    const track = TRACK.translated('en');
    await until(() => Date.now() - (first.lastLoudAt.get(track) ?? 0) < 60, 30_000, 'tr-en sonando');
    const pausedAt = Date.now();
    await control.localParticipant?.publishData(
      encodeMessage({ v: 1, type: 'control', action: 'pause', atMs: pausedAt }),
      {
        reliable: true,
        topic: TOPIC.control,
        destination_identities: [IDENTITY.translator],
      },
    );
    await until(() => first.statuses.some((s) => s.state === 'paused'), 3000, 'status paused');
    await sleep(1500);
    const lastLoud = first.lastLoudAt.get(track) ?? 0;
    expect(lastLoud - pausedAt).toBeLessThan(500);
    expect(w.manager.get(sessionId)?.state).toBe('paused');

    // 5. resume.
    await control.localParticipant?.publishData(
      encodeMessage({ v: 1, type: 'control', action: 'resume', atMs: Date.now() }),
      {
        reliable: true,
        topic: TOPIC.control,
        destination_identities: [IDENTITY.translator],
      },
    );
    await until(() => w.manager.get(sessionId)?.state === 'live', 3000, 'live tras resume');

    // 6. flag de un oyente.
    await late.room.localParticipant?.publishData(
      encodeMessage({ v: 1, type: 'flag', lang: 'en', seq: sinceSeq, reason: 'wrong_name' }),
      { reliable: true, topic: TOPIC.flag, destination_identities: [IDENTITY.translator] },
    );
    await until(() => first.statuses.some((s) => s.flagsTotal === 1), 3000, 'flagsTotal = 1');
  });
});
