import { describe, expect, it } from 'vitest';
import { createMetrics } from '../src/metrics/registry';
import { SessionCost } from '../src/session/cost-meter';

const MIN = 60_000;

describe('SessionCost', () => {
  it('el directo empieza con la sesión live Y el micro publicado; rg_cost_usd_total por componente', async () => {
    let t = 0;
    const metrics = createMetrics();
    const c = new SessionCost(metrics, { now: () => t, ttsProvider: 'soniox' });
    for (const id of ['es', 'en']) c.meter.openStream(id);
    c.setSessionLive(true);
    t = MIN; // live pero sin micro: sigue siendo precalentado
    expect(c.sync().liveUsd).toBe(0);
    c.setMicLive(true);
    t = 31 * MIN;
    c.meter.addTts('en', 1200, 15_000);
    const s = c.sync();
    expect(s.live.sttUsd).toBeCloseTo(2 * 0.5 * 0.12, 10);
    expect(s.live.ttsUsd).toBeCloseTo((1200 / 3600) * 0.7, 10);
    expect(s.prewarm.sttUsd).toBeCloseTo(2 * (1 / 60) * 0.12, 10);
    c.sync(); // sin cambios: no vuelve a sumar
    const text = await metrics.registry.metrics();
    const value = (component: string) =>
      Number(text.match(new RegExp(`rg_cost_usd_total{component="${component}"} ([0-9.e-]+)`))?.[1]);
    expect(value('stt')).toBeCloseTo(s.live.sttUsd, 10);
    expect(value('tts')).toBeCloseTo(s.live.ttsUsd, 10);
    expect(value('prewarm')).toBeCloseTo(s.prewarm.totalUsd, 10);
  });

  it('proveedor: cartesia por caracteres; mock como Soniox', () => {
    const c = new SessionCost(createMetrics(), { now: () => 0, ttsProvider: 'cartesia' });
    c.meter.addTts('de', 10, 1_000_000, 'live');
    expect(c.sync().live.ttsUsd).toBeCloseTo(50, 10);
    const m = new SessionCost(createMetrics(), { now: () => 0, ttsProvider: 'mock' });
    m.meter.addTts('de', 3600, 0, 'live');
    expect(m.sync().live.ttsUsd).toBeCloseTo(0.7, 10);
  });
});
