import { describe, expect, it } from 'vitest';
import {
  CostMeter,
  costPerSpokenHourPerLang,
  estimateTour,
  monthlyPlanCostUsd,
  sttCostUsd,
  ttsCostUsd,
} from '../src/cost';

const MIN = 60_000;

describe('coste (BRIEFING §8.9)', () => {
  it('tour típico: 90 min de sesión, 60 hablados, 3 idiomas → 2,82 $', () => {
    const e = estimateTour({ sessionMin: 90, spokenMin: 60, langs: 3 });
    expect(e.sttUsd).toBeCloseTo(0.72, 10);
    expect(e.ttsUsd).toBeCloseTo(2.1, 10);
    expect(e.totalUsd).toBeCloseTo(2.82, 10);
  });

  it('con Cartesia: 3 h de audio ≈ 150 000 caracteres × 50 $/M + STT ≈ 8,2 $', () => {
    const e = estimateTour({ sessionMin: 90, spokenMin: 60, langs: 3, ttsProvider: 'cartesia' });
    expect(e.ttsUsd).toBeCloseTo(7.5, 6);
    expect(e.totalUsd).toBeCloseTo(8.22, 6);
    expect(ttsCostUsd('cartesia', 99, 1_000_000)).toBe(50);
  });

  it('hora hablada por idioma 0,82 $; plan Guía (5 h × 2 idiomas) ≈ 8,8 $/mes', () => {
    expect(costPerSpokenHourPerLang()).toBeCloseTo(0.82, 10);
    expect(monthlyPlanCostUsd(5, 2)).toBeCloseTo(8.8, 10);
    expect(sttCostUsd(1)).toBe(0.12);
  });

  it('separa precalentado y directo; el directo empieza con startLive', () => {
    let t = 0;
    const m = new CostMeter({ now: () => t, ttsProvider: 'soniox' });
    for (const id of ['es', 'en', 'fr', 'de']) m.openStream(id);
    m.addTts('en', 1, 3); // frase de precalentado
    t = 2 * MIN; // 2 min de precalentado con 4 flujos ≈ 0,8 céntimos/min
    m.startLive();
    m.startLive(); // idempotente
    t += 60 * MIN;
    m.addTts('en', 3600, 50_000);
    m.addTts('fr', 1800, 25_000);
    const s = m.snapshot();
    expect(s.prewarm.sttHours).toBeCloseTo((4 * 2) / 60, 10);
    expect(s.prewarm.sttUsd / 2).toBeCloseTo(0.008, 4); // por minuto
    expect(s.prewarm.ttsHours).toEqual({ en: 1 / 3600 });
    expect(s.live.sttHours).toBeCloseTo(4, 10);
    expect(s.live.sttUsd).toBeCloseTo(0.48, 10);
    expect(s.live.ttsUsd).toBeCloseTo(0.7 + 0.35, 10);
    expect(s.liveUsd).toBeCloseTo(0.48 + 1.05, 10);
    expect(s.totalUsd).toBeCloseTo(s.liveUsd + s.prewarm.totalUsd, 10);
    expect(s.liveSince).toBe(2 * MIN);
  });

  it('flujos que se cierran y se reabren (reconexión) suman todos sus tramos', () => {
    let t = 0;
    const m = new CostMeter({ now: () => t, ttsProvider: 'soniox' });
    m.startLive();
    m.openStream('en');
    m.openStream('en'); // ya abierto: no cambia nada
    t = 30 * MIN;
    m.closeStream('en');
    t = 40 * MIN; // 10 min cerrado: no cuenta
    m.openStream('en');
    t = 70 * MIN;
    m.closeStream('en');
    m.closeStream('nada');
    expect(m.snapshot().live.sttHours).toBeCloseTo(1, 10);
  });

  it('Cartesia en el contador cobra por caracteres; mock se valora como Soniox', () => {
    const m = new CostMeter({ now: () => 0, ttsProvider: 'cartesia' });
    m.startLive();
    m.addTts('de', 3600, 200_000);
    expect(m.snapshot().live.ttsUsd).toBeCloseTo(10, 10);
    const k = new CostMeter({ now: () => 0, ttsProvider: 'mock' });
    k.addTts('de', 3600, 0, 'live');
    expect(k.snapshot().live.ttsUsd).toBeCloseTo(0.7, 10);
  });
});
