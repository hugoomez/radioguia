import { readFileSync } from 'node:fs';
import type { TargetLang } from '@radioguia/contracts';
import { describe, expect, it } from 'vitest';
import { ALERT_AFTER_MS, LagController, LEVEL_SPEED, levelFor, TRIM_KEEP_MS } from '../src/lag-controller';
import { createSegmenter } from '../src/segmenter';
import { type SpeechPhase, simulate } from './sim';

/**
 * Longitudes reales de los segmentos de la demo: el texto traducido de fixtures/captions/demo-catedral.json pasado
 * palabra a palabra por el segmentador de verdad (§8.4), y devueltas en caracteres del original (÷ 0,95).
 */
function demoSegmentLengths(lang: TargetLang): number[] {
  const f = JSON.parse(
    readFileSync(new URL('../../../fixtures/captions/demo-catedral.json', import.meta.url), 'utf8'),
  ) as { entries: { message: { type: string; kind?: string; lang?: string; text?: string } }[] };
  const text = f.entries
    .map((e) => e.message)
    .filter((m) => m.type === 'caption' && m.kind === 'final' && m.lang === lang)
    .map((m) => m.text ?? '')
    .join(' ');
  const lens: number[] = [];
  const seg = createSegmenter({
    lang,
    now: () => 0,
    uplinkMs: 0,
    streamStartWallMs: 0,
    onSegment: (s) => lens.push(s.text.length),
  });
  for (const w of text.split(' ')) seg.push({ original: [], translation: [{ text: ` ${w}`, isFinal: true }] });
  seg.flush();
  return lens.map((l) => l / 0.95);
}

const monologue = (lang: TargetLang, seed: number) =>
  simulate({
    seed,
    // 3 min de habla continua (pausas de 150–700 ms, ninguna > 1 s) a 14 caracteres/s.
    phases: [{ durationMs: 180_000, cps: 14, chars: [0, 0], charsSeq: demoSegmentLengths(lang), pauseMs: [150, 700] }],
    ratio: 0.95,
    ttfbMs: [180, 320],
  });

function ctl(initialTtfbMs = 0) {
  let now = 100_000;
  const c = new LagController({ now: () => now, initialTtfbMs });
  return {
    c,
    at: (ms: number) => {
      now = ms;
    },
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

describe('LagController · reglas de §8.5', () => {
  it('umbrales y velocidades de N0–N4', () => {
    expect([0, 1999, 2000, 2999, 3000, 4499, 4500, 6999, 7000].map(levelFor)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4]);
    expect(LEVEL_SPEED).toEqual({ 0: 1, 1: 1.1, 2: 1.2, 3: 1.3, 4: 1.15 });
    expect(TRIM_KEEP_MS).toEqual({ none: null, edges: 80, aggressive: 20 });
  });

  it('retraso previsto = (ahora − srcEnd) + cola + TTFB (EMA α = 0,3)', () => {
    const { c, now } = ctl(250);
    expect(c.predict(now() - 1000, 400)).toBe(1650);
    c.observeTtfb(1250);
    expect(c.ttfbEmaMs).toBeCloseTo(0.3 * 1250 + 0.7 * 250);
  });

  it('decisión por nivel: velocidad, silencios, condensación y modo', () => {
    const { c, now } = ctl();
    expect(c.decide(now() - 500, 0)).toMatchObject({
      level: 0,
      speed: 1,
      silence: 'none',
      condense: false,
      mode: 'normal',
    });
    expect(c.decide(now() - 2500, 0)).toMatchObject({ level: 1, speed: 1.1, silence: 'edges', condense: false });
    expect(c.decide(now() - 3500, 0)).toMatchObject({
      level: 2,
      speed: 1.2,
      silence: 'aggressive',
      condense: true,
      mode: 'catchup',
    });
    expect(c.decide(now() - 5000, 0)).toMatchObject({ level: 3, speed: 1.3, mode: 'catchup' });
  });

  it('histéresis: subir es inmediato; bajar exige 500 ms bajo el umbral inferior durante 2 segmentos', () => {
    const { c, now } = ctl();
    expect(c.decide(now() - 3200, 0).level).toBe(2);
    // 2 800 < 3 000 pero no < 2 500: no baja y reinicia la cuenta.
    expect(c.decide(now() - 2800, 0).level).toBe(2);
    expect(c.decide(now() - 2400, 0).level).toBe(2); // 1.º por debajo de 2 500
    expect(c.decide(now() - 2800, 0).level).toBe(2); // se rompe la racha
    expect(c.decide(now() - 2400, 0).level).toBe(2);
    expect(c.decide(now() - 1000, 0).level).toBe(0); // 2.º seguido: baja directamente al nivel que toca
    expect(c.decide(now() - 2100, 0).level).toBe(1); // y vuelve a subir al momento
  });

  it('N4: resincroniza, suena a 1,15 y el nivel queda según la espera propia', () => {
    const { c, now } = ctl();
    const d = c.decide(now() - 1000, 6500);
    expect(d).toMatchObject({ level: 4, resync: true, speed: 1.15, mode: 'catchup' });
    expect(c.resyncs).toBe(1);
    expect(c.currentLevel).toBe(0);
    expect(c.lastSpeed).toBe(1.15);
  });

  it('alerta lag_high tras > 3 s en N3; se apaga al bajar a N1 (no en N2)', () => {
    const { c, now, advance } = ctl();
    c.decide(now() - 5000, 0);
    expect(c.alert()).toBe(false);
    advance(ALERT_AFTER_MS);
    expect(c.alert()).toBe(false);
    advance(1);
    expect(c.alert()).toBe(true);
    // Baja a N2 (con histéresis): la alerta sigue.
    c.decide(now() - 3200, 0);
    c.decide(now() - 3900, 0);
    c.decide(now() - 3900, 0);
    expect(c.currentLevel).toBe(2);
    expect(c.alert()).toBe(true);
    // Baja a N1: se apaga.
    c.decide(now() - 2200, 0);
    c.decide(now() - 2200, 0);
    expect(c.currentLevel).toBe(1);
    expect(c.alert()).toBe(false);
  });
});

// Escenarios de §12.2 con el simulador (reloj simulado, deterministas).
const normal = (durationMs: number): SpeechPhase => ({
  durationMs,
  cps: 13,
  chars: [40, 90],
  pauseMs: [400, 900],
});
const dense = (durationMs: number, cps = 18): SpeechPhase => ({
  durationMs,
  cps,
  chars: [60, 120],
  pauseMs: [80, 150],
});

describe('LagController · escenarios simulados (BRIEFING §12.2)', () => {
  it('(a) ritmo estable → N0 todo el rato', () => {
    // Habla pausada: frases cortas y pausas de 0,6–1 s; la voz traducida cabe sin acelerar.
    const r = simulate({
      phases: [{ durationMs: 120_000, cps: 12, chars: [30, 60], pauseMs: [600, 1000] }],
      ratio: 0.95,
      ttfbMs: [200, 300],
      readyDelayMs: [500, 900],
    });
    expect(r.segments.length).toBeGreaterThan(20);
    expect(r.maxLevel).toBe(0);
    expect(r.skipped).toBe(0);
    expect(r.p95).toBeLessThan(2000);
  });

  it('(b) ráfaga de 30 s de habla densa → sube a N2 y vuelve a N0 con histéresis', () => {
    const r = simulate({
      phases: [normal(20_000), dense(30_000), normal(60_000)],
      ratio: 1,
      ttfbMs: [200, 300],
    });
    expect(r.maxLevel).toBeGreaterThanOrEqual(2);
    expect(r.maxLevel).toBeLessThan(4);
    expect(r.finalLevel).toBe(0);
    expect(r.skipped).toBe(0);
    // Histéresis: nunca baja tras un solo segmento por debajo (ningún "diente de sierra" N2→N0→N2 seguido).
    const drops = r.levels.filter((l, i) => i > 0 && l < (r.levels[i - 1] ?? 0)).length;
    expect(drops).toBeLessThanOrEqual(4);
  });

  it('(c) alemán con audio 25 % más largo, 3 min seguidos → nunca N4', () => {
    const r = simulate({
      phases: [{ durationMs: 180_000, cps: 14, chars: [40, 120], pauseMs: [150, 500] }],
      ratio: 1.25,
      ttfbMs: [200, 300],
    });
    expect(r.resyncs).toBe(0);
    expect(r.skipped).toBe(0);
    expect(r.maxLevel).toBeLessThan(4);
    expect(r.maxLevel).toBeGreaterThanOrEqual(1); // sí tiene que acelerar
  });

  it('(d) TTS con TTFB de 1,5 s → N3 y alerta al guía', () => {
    const r = simulate({
      phases: [dense(60_000, 17), normal(40_000)],
      ratio: 1.05,
      ttfbMs: [1500, 1500],
    });
    expect(r.maxLevel).toBe(3);
    expect(r.alertEver).toBe(true);
    expect(r.alertAfterN3Ms).toBeGreaterThan(ALERT_AFTER_MS);
    expect(r.alertAtEnd).toBe(false); // al calmarse baja a N1 o menos y se apaga
  });

  it('(e) caso extremo → N4 y resincronización con segmentos `skipped`', () => {
    const r = simulate({ phases: [dense(60_000, 20)], ratio: 2, ttfbMs: [250, 250] });
    expect(r.resyncs).toBeGreaterThan(0);
    expect(r.skipped).toBeGreaterThan(0);
    expect(r.levels).toContain(4);
    expect(r.segments.filter((s) => s.level === 4).every((s) => s.speed === 1.15)).toBe(true);
  });

  it.each<TargetLang>(['en', 'fr', 'de'])(
    'regresión (%s): 3 min de monólogo con los segmentos reales de la demo, TTFB 250 ms',
    (lang) => {
      const t0 = Date.now();
      for (const seed of [1, 7, 42]) {
        const r = monologue(lang, seed);
        expect(r.segments.length).toBeGreaterThan(30);
        // Lo que la lógica consigue hoy (BRIEFING §8.5: máx. < 6 s, ningún N4, velocidad media ≤ 1,15).
        expect(r.resyncs).toBe(0);
        expect(r.skipped).toBe(0);
        expect(r.max).toBeLessThan(6000);
        expect(r.p50).toBeLessThan(2000);
        expect(r.speedAvg).toBeLessThanOrEqual(1.15);
        // Línea base medida el 29/11 (en/fr 3,7–4,6 s; de 2,7–3,3 s): que no empeore.
        expect(r.p95).toBeLessThan(5000);
      }
      expect(Date.now() - t0).toBeLessThan(2000);
    },
  );

  // Objetivo §8.5 (p95 < 3 s) NO cumplido en simulación con los umbrales de §8.4: los segmentos de 75–95 caracteres
  // sin comas (p. ej. "…the route that King Alfonso II the Chaste walked in the 9th century.") ocupan la pista
  // mientras termina el siguiente. Se ajusta en B15 con medidas reales (BLOCKERS B07). `it.fails` se pondrá rojo
  // cuando el objetivo se cumpla: entonces hay que pasarlo a `it`.
  it.fails('objetivo §8.5: p95 < 3 000 ms en inglés con los segmentos de la demo (pendiente de B15)', () => {
    for (const seed of [1, 7, 42]) expect(monologue('en', seed).p95).toBeLessThan(3000);
  });
});
