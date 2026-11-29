import { describe, expect, it } from 'vitest';
import { computeCostReport, renderCostMarkdown } from '../src/cost-report';

describe('informe de coste por tour (B09)', () => {
  // 3 min hablados, 3 idiomas, voz traducida un poco más corta que el original (en/fr) o más larga (de).
  const input = {
    sessionSeconds: 180,
    spokenSeconds: 180,
    langs: [
      { lang: 'en', ttsSeconds: 172.8 },
      { lang: 'fr', ttsSeconds: 183.6 },
      { lang: 'de', ttsSeconds: 201.6 },
    ],
    listeners: 30,
    ttsProvider: 'soniox' as const,
    workerCostUsd: 0.1,
  };

  it('coste medido: 4 flujos × 0,05 h + voz por idioma', () => {
    const r = computeCostReport(input);
    expect(r.measured.sttStreams).toBe(4);
    expect(r.measured.sttHoursPerStream).toBeCloseTo(0.05, 10);
    expect(r.measured.sttUsd).toBeCloseTo(0.024, 10);
    expect(r.measured.tts.map((t) => [t.lang, Number(t.hours.toFixed(3))])).toEqual([
      ['en', 0.048],
      ['fr', 0.051],
      ['de', 0.056],
    ]);
    expect(r.measured.ttsUsd).toBeCloseTo((558 / 3600) * 0.7, 10);
    expect(r.measured.totalUsd).toBeCloseTo(0.024 + (558 / 3600) * 0.7, 10);
  });

  it('extrapolación: ratio medido, estimación del briefing (2,82 $), por oyente, hora e idioma, plan Guía', () => {
    const r = computeCostReport(input);
    expect(r.ttsPerSpoken).toBeCloseTo(558 / (3 * 180), 10);
    expect(r.tour.briefingUsd).toBeCloseTo(2.82, 10);
    expect(r.tour.measuredUsd).toBeCloseTo(0.72 + 3 * 1 * (558 / 540) * 0.7, 10);
    expect(r.tour.perListenerUsd[30]).toBeCloseTo(r.tour.measuredUsd / 30, 10);
    expect(r.perSpokenHourPerLangUsd).toBeCloseTo(0.12 + (558 / 540) * 0.7, 10);
    expect(r.planGuia).toMatchObject({ hours: 5, langs: 2, feeEur: 39 });
    expect(r.planGuia.aiUsd).toBeCloseTo(5 * (0.12 + 2 * r.perSpokenHourPerLangUsd), 10);
  });

  it('Markdown con las tablas del plan, sin convertir divisas', () => {
    const md = renderCostMarkdown(computeCostReport(input), { minutes: 3, listeners: 30 });
    expect(md).toContain('## Coste medido en esta ejecución (3,0 min, 3 idiomas, 30 oyentes)');
    expect(md).toContain('| STT+traducción | 4 flujos × 0,050 h | 0,024 $ |');
    expect(md).toContain('| TTS | en 0,048 h, fr 0,051 h, de 0,056 h |');
    expect(md).toContain('| estimación del briefing | 2,82 $ |');
    expect(md).toContain('## Coste por hora hablada e idioma:');
    expect(md).toContain('(briefing: 0,82 $)');
    expect(md).toContain('## Margen del plan Guía (39 €/mes, 5 h × 2 idiomas)');
    expect(md).toContain('Contador del worker (`status.costUsd`, solo directo): 0,100 $.');
    expect(md).toContain('Sin conversión de divisas');
  });

  it('mock se valora como Soniox; Cartesia por caracteres; sin idiomas no falla', () => {
    const mock = computeCostReport({ ...input, ttsProvider: 'mock' });
    expect(mock.measured.ttsUsd).toBeCloseTo(computeCostReport(input).measured.ttsUsd, 10);
    const cartesia = computeCostReport({ ...input, ttsProvider: 'cartesia' });
    expect(cartesia.measured.ttsUsd).toBeCloseTo(558 * (150_000 / 10_800) * 50e-6, 10);
    const none = computeCostReport({ ...input, langs: [], workerCostUsd: undefined });
    expect(none.measured.sttStreams).toBe(1);
    expect(none.measured.workerCostUsd).toBeNull();
    expect(renderCostMarkdown(none, { minutes: 3, listeners: 0 })).not.toContain('Contador del worker');
  });
});
