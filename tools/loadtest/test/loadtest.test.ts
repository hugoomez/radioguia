import { describe, expect, it } from 'vitest';
import { parseArgs, parseLangs } from '../src/args';
import { GapDetector, rms } from '../src/bot';
import { pickVictims } from '../src/chaos';
import { packageName, planBots } from '../src/index';
import { renderMarkdown } from '../src/report';
import { aggregate, allOk, type BotResult, criteria, percentile } from '../src/stats';

const bot = (over: Partial<BotResult> = {}): BotResult => ({
  id: 'en-1',
  lang: 'en',
  joined: true,
  joinError: null,
  joinMs: 800,
  firstAudioMs: 1200,
  gaps: 0,
  activeMinutes: 3,
  finals: 30,
  captionDelaysMs: [1500, 1800, 2100],
  reconnections: 0,
  recoveriesMs: [],
  lostAfterChaos: false,
  peakConnected: true,
  ...over,
});

describe('argumentos', () => {
  it('reparto explícito y equitativo de idiomas', () => {
    expect(parseLangs('en:15,fr:10,de:10,es:5', 40)).toEqual([
      { lang: 'en', count: 15 },
      { lang: 'fr', count: 10 },
      { lang: 'de', count: 10 },
      { lang: 'es', count: 5 },
    ]);
    expect(parseLangs('en,fr,de', 10).map((l) => l.count)).toEqual([4, 3, 3]);
    expect(() => parseLangs('xx:3', 3)).toThrow();
  });

  it('parseArgs con valores por defecto y entorno local/cloud', () => {
    const a = parseArgs([
      '--api',
      'http://localhost:3000/',
      '--code',
      'oviedo',
      '--listeners',
      '40',
      '--langs',
      'en:20,fr:20',
      '--chaos',
      '0.2',
      '--procs',
      '4',
    ]);
    expect(a).toMatchObject({
      api: 'http://localhost:3000',
      code: 'OVIEDO',
      listeners: 40,
      chaos: 0.2,
      procs: 4,
      env: 'local',
      durationSec: 180,
    });
    expect(parseArgs(['--api', 'https://rg.vercel.app']).env).toBe('cloud');
    expect(() => parseArgs(['--chaos', '2'])).toThrow();
  });

  it('planBots intercala idiomas', () => {
    expect(packageName).toBe('@radioguia/loadtest');
    const plan = planBots(parseArgs(['--langs', 'en:2,fr:1']));
    expect(plan.map((b) => b.id)).toEqual(['en-1', 'fr-1', 'en-2']);
  });
});

describe('audio', () => {
  it('rms de una trama', () => {
    expect(rms(new Int16Array([0, 0, 0]))).toBe(0);
    expect(rms(new Int16Array([1000, -1000]))).toBe(1000);
  });

  it('GapDetector cuenta silencios > 200 ms solo dentro de los segmentos anunciados', () => {
    const g = new GapDetector();
    g.segment(0, 3000);
    g.segment(2000, 1000); // encadenado: 3000–4000
    for (let t = 0; t <= 1000; t += 20) g.frame(t, true);
    g.frame(1400, true); // corte de 400 ms en mitad del segmento: cuenta
    for (let t = 1420; t <= 4000; t += 20) g.frame(t, true);
    g.frame(4600, true); // pausa entre segmentos (fuera de ventana): no cuenta
    expect(g.gaps).toBe(1);
  });

  it('GapDetector: sin segmentos no cuenta nada y reset() olvida el silencio del corte', () => {
    const g = new GapDetector();
    g.frame(0, true);
    g.frame(600, true);
    expect(g.gaps).toBe(0);
    g.segment(1000, 5000);
    g.frame(1300, true); // empieza dentro del margen del borde: no cuenta
    g.reset();
    g.frame(3000, true); // reconexión: se mide como recuperación
    expect(g.gaps).toBe(0);
  });
});

describe('caos', () => {
  it('elige ceil(fracción × n) entre los conectados', () => {
    const bots = Array.from({ length: 10 }, (_, i) => ({ connected: i !== 0, chaosCycle: async () => {}, i }));
    const v = pickVictims(bots, 0.2, () => 0);
    expect(v).toHaveLength(2);
    expect(v.every((b) => b.connected)).toBe(true);
    expect(new Set(v).size).toBe(2);
  });
});

describe('estadísticas e informe', () => {
  it('percentiles', () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
    expect(percentile([5, 1, 3], 50)).toBe(3);
  });

  it('agrega y evalúa los criterios (✅ con 40 bots sanos)', () => {
    const results = Array.from({ length: 40 }, (_, i) => bot({ id: `b${i}`, lang: i % 2 ? 'fr' : 'en' }));
    const agg = aggregate(results, 40, 180, 22);
    expect(agg).toMatchObject({ bots: 40, failedJoins: 0, joinP95: 800, gapsPerBotMinute: 0, lostBots: 0 });
    expect(agg.finalsPerMinute).toBeCloseTo(10);
    const crit = criteria(agg, { chaos: 0 });
    expect(allOk(crit)).toBe(true);
    const md = renderMarkdown(parseArgs([]), agg, crit, {
      startedAt: new Date('2026-11-30T09:00:00Z'),
      commit: 'abc1234',
      workerVersion: 'mock',
      incidents: [],
    });
    expect(md).toContain('| Bots conectados a la vez | ≥ 30 | 40 | ✅ |');
    expect(md).toContain('| en | 20 |');
  });

  it('con caos: recuperación lenta o bots perdidos → ❌', () => {
    const results = [
      bot({ recoveriesMs: [7000] }),
      bot({ lostAfterChaos: true }),
      bot({ joined: false, joinError: 'token 429' }),
    ];
    const crit = criteria(aggregate(results, 2, 60, null), { chaos: 0.2 });
    const byName = Object.fromEntries(crit.map((c) => [c.name, c.ok]));
    expect(byName['Bots conectados a la vez']).toBe(false);
    expect(byName['Uniones fallidas']).toBe(false);
    expect(byName['Recuperación con caos (p95)']).toBe(false);
    expect(byName['Bots perdidos con caos']).toBe(false);
    expect(byName['CPU del worker']).toBeNull();
    expect(allOk(crit)).toBe(false);
  });
});
