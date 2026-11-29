// Integración (plan B §B06): 3 idiomas con motores mock. Con TTS perezoso y solo un oyente francés, solo tr-fr
// tiene voz (en y de siguen con subtítulos); en demo (lazyTts=false), los 3. Necesita `pnpm infra:up`.
import type { ChildProcess } from 'node:child_process';
import { IDENTITY, type TargetLang, TRACK } from '@radioguia/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { createWorker, loadConfig, type Worker } from '../../src/index';
import { fakeGuide, newSessionId, startRequest, TestListener, until } from './helpers';

const SECRET = 'integration-secret-0123456789';
const LANGS: TargetLang[] = ['en', 'fr', 'de'];
const TRACKS = LANGS.map((l) => TRACK.translated(l));

describe.skipIf(!process.env.LIVEKIT_IT)('varios idiomas y TTS perezoso (motores mock)', () => {
  let worker: Worker | null = null;
  let guide: ChildProcess | null = null;
  let listener: TestListener | null = null;

  afterEach(async () => {
    guide?.kill();
    await listener?.leave();
    await worker?.manager.shutdown('admin');
    await worker?.app.close();
    guide = null;
    listener = null;
    worker = null;
  });

  async function run(lazyTts: boolean) {
    const sessionId = newSessionId();
    worker = createWorker({
      config: loadConfig({ NODE_ENV: 'test', WORKER_SHARED_SECRET: SECRET, LOG_LEVEL: 'warn' }),
      createCallback: () => ({ metrics: async () => true, summary: async () => true }),
    });
    // El oyente es francés, pero escucha las tres pistas para comprobar cuáles tienen voz.
    listener = new TestListener(TRACKS);
    await listener.join(sessionId, IDENTITY.listener('itmultilang0001'), { role: 'listener', lang: 'fr' });
    const res = await worker.app.inject({
      method: 'POST',
      url: `/v1/sessions/${sessionId}/start`,
      headers: { authorization: `Bearer ${SECRET}` },
      payload: await startRequest(sessionId, { targetLangs: LANGS, limits: { lazyTts } }),
    });
    expect(res.statusCode).toBe(202);
    const w = worker;
    await until(() => w.manager.get(sessionId)?.state === 'live', 10_000, 'sesión live');
    const l = listener;
    await until(() => l.statuses.some((s) => s.langs.fr?.listeners === 1), 5_000, 'listeners.fr = 1');
    guide = fakeGuide(sessionId);
    // Los dos primeros finales de cada idioma (subtítulos siempre, haya voz o no).
    await until(
      () => LANGS.every((lang) => l.captions.filter((c) => c.lang === lang && c.kind === 'final').length >= 2),
      30_000,
      '2 finales por idioma',
    );
    await until(() => l.voiced(TRACK.translated('fr')) >= 1500, 15_000, '≥ 1,5 s de voz en tr-fr');
    return { sessionId, l };
  }

  it('lazyTts: solo el idioma con oyente (fr) tiene voz', { timeout: 90_000 }, async () => {
    const { l } = await run(true);
    // Margen para que, si en/de sonaran, se notara.
    await new Promise((r) => setTimeout(r, 1500));
    expect(l.voiced(TRACK.translated('en'))).toBe(0);
    expect(l.voiced(TRACK.translated('de'))).toBe(0);
    const finals = (lang: TargetLang) => l.captions.filter((c) => c.lang === lang && c.kind === 'final');
    expect(finals('fr').some((c) => c.audio && !c.audio.skipped)).toBe(true);
    expect(finals('en').every((c) => c.audio === undefined)).toBe(true);
    expect(finals('de').every((c) => c.audio === undefined)).toBe(true);
    const last = l.statuses.at(-1);
    expect(last?.langs.fr).toMatchObject({ mode: 'normal', ttsActive: true, listeners: 1 });
    expect(last?.langs.en).toMatchObject({ mode: 'off', ttsActive: false, listeners: 0 });
    expect(last?.langs.de).toMatchObject({ mode: 'off', ttsActive: false });
  });

  it('demo (lazyTts=false): los tres idiomas tienen voz', { timeout: 90_000 }, async () => {
    const { l } = await run(false);
    await until(
      () => LANGS.every((lang) => l.voiced(TRACK.translated(lang)) >= 1000),
      15_000,
      '≥ 1 s de voz en tr-en, tr-fr y tr-de',
    );
    const last = l.statuses.at(-1);
    for (const lang of LANGS) expect(last?.langs[lang]).toMatchObject({ mode: 'normal', ttsActive: true });
  });
});
