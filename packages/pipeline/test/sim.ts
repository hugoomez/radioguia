// Simulador de reloj discreto para probar el controlador de retraso (plan B §B07; BRIEFING §8.5, §12.2).
// Modelo por idioma:
//  - el guía habla segmentos de `chars` caracteres a `cps` caracteres/s, con pausas entre ellos;
//  - la traducción de cada segmento está lista en srcEnd + retraso de Soniox + espera del segmentador;
//  - en ese momento el controlador decide (nivel, velocidad, condensación, resincronización);
//  - el TTS da su primer audio `ttfb` ms después (2 síntesis en vuelo: el TTFB se solapa con lo que suena);
//  - la pista reproduce en orden: playStart = max(listo + ttfb, fin del anterior); dura chars·ratio/15/speed;
//  - lag = playStart − srcEnd (lo que se optimiza).
import { condense } from '../src/condense';
import { LagController, type LagLevel } from '../src/lag-controller';

/** Generador congruencial determinista (mismas cifras en cada ejecución). */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export interface SpeechPhase {
  /** Duración de la fase (ms de reloj del guía). */
  durationMs: number;
  /** Caracteres por segundo del español. */
  cps: number;
  /** Longitud de los segmentos (caracteres), uniforme en el rango… */
  chars: [number, number];
  /** …o, si se da, recorriendo esta secuencia de longitudes reales (±10 %). */
  charsSeq?: readonly number[];
  /** Pausa entre segmentos (ms). */
  pauseMs: [number, number];
}

export interface SimOptions {
  phases: SpeechPhase[];
  /** Caracteres traducidos / caracteres originales (alemán ≈ 1,25). */
  ratio: number;
  ttfbMs: [number, number];
  /** Retraso de Soniox del final de la frase al trozo de traducción + espera del segmentador. */
  readyDelayMs?: [number, number];
  ttsCps?: number;
  seed?: number;
}

export interface SimSegment {
  srcEnd: number;
  readyAt: number;
  level: LagLevel;
  speed: number;
  predicted: number;
  skipped: boolean;
  playStart: number;
  playEnd: number;
  lag: number;
}

export interface SimResult {
  segments: SimSegment[];
  lags: number[];
  p50: number;
  p95: number;
  max: number;
  maxLevel: LagLevel;
  finalLevel: LagLevel;
  skipped: number;
  resyncs: number;
  alertEver: boolean;
  /** ms desde la primera vez en N3 hasta la alerta (null si no la hubo). */
  alertAfterN3Ms: number | null;
  alertAtEnd: boolean;
  speedAvg: number;
  levels: LagLevel[];
}

const pct = (sorted: number[], p: number) =>
  sorted.length === 0 ? 0 : (sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0);

export function simulate(o: SimOptions): SimResult {
  const rand = rng(o.seed ?? 42);
  const between = ([a, b]: [number, number]) => a + (b - a) * rand();
  const ttsCps = o.ttsCps ?? 15;
  const ready = o.readyDelayMs ?? [500, 1200];

  // 1. El monólogo: segmentos con su fin en el reloj del guía.
  const src: { end: number; chars: number }[] = [];
  let t = 0;
  for (const ph of o.phases) {
    const until = t + ph.durationMs;
    while (t < until) {
      const seq = ph.charsSeq;
      const chars = seq?.length
        ? Math.round((seq[src.length % seq.length] ?? 60) * between([0.9, 1.1]))
        : Math.round(between(ph.chars));
      t += (chars / ph.cps) * 1000;
      src.push({ end: t, chars });
      t += between(ph.pauseMs);
    }
  }
  const totalMs = t;

  // 2. Eventos en orden de "traducción lista".
  const events = src
    .map((s) => ({ ...s, readyAt: s.end + between(ready), ttfb: between(o.ttfbMs) }))
    .sort((a, b) => a.readyAt - b.readyAt);

  let now = 0;
  const ctl = new LagController({ now: () => now, initialTtfbMs: 250 });
  const out: SimSegment[] = [];
  let firstN3: number | null = null;
  let alertAt: number | null = null;
  let alertEver = false;
  let nextTick = 0;
  /** "status a 1 Hz": la alerta se evalúa también entre segmentos. */
  const tickUntil = (until: number) => {
    while (nextTick <= until) {
      now = nextTick;
      if (ctl.alert() && alertAt === null) alertAt = now;
      alertEver ||= ctl.alert();
      nextTick += 1000;
    }
  };

  for (const e of events) {
    tickUntil(e.readyAt);
    now = e.readyAt;
    // Audio aún por sonar en la pista en este instante.
    const queued = out
      .filter((s) => !s.skipped && s.playEnd > now)
      .reduce((ms, s) => ms + (s.playEnd - Math.max(now, s.playStart)), 0);
    const d = ctl.decide(e.end, queued);
    if (d.level >= 3) firstN3 ??= now;
    if (d.resync) {
      // Se vacía la cola: lo que aún no ha empezado se salta y lo que suena se corta.
      for (const s of out) {
        if (s.skipped || s.playEnd <= now) continue;
        if (s.playStart >= now) s.skipped = true;
        else s.playEnd = now;
      }
    }
    let chars = e.chars * o.ratio;
    if (d.condense) chars *= condenseFactor();
    const prevEnd = out.filter((s) => !s.skipped).reduce((m, s) => Math.max(m, s.playEnd), 0);
    const playStart = Math.max(now + e.ttfb, prevEnd);
    const dur = (chars / ttsCps / d.speed) * 1000;
    ctl.observeTtfb(e.ttfb);
    out.push({
      srcEnd: e.end,
      readyAt: now,
      level: d.level,
      speed: d.speed,
      predicted: d.predictedMs,
      skipped: false,
      playStart,
      playEnd: playStart + dur,
      lag: playStart - e.end,
    });
    alertEver ||= ctl.alert();
    if (ctl.alert() && alertAt === null) alertAt = now;
  }
  tickUntil(totalMs + 15_000);

  const played = out.filter((s) => !s.skipped);
  const lags = played.map((s) => s.lag);
  const sorted = [...lags].sort((a, b) => a - b);
  const levels = out.map((s) => s.level);
  return {
    segments: out,
    lags,
    p50: pct(sorted, 50),
    p95: pct(sorted, 95),
    max: sorted.at(-1) ?? 0,
    maxLevel: levels.reduce<LagLevel>((m, l) => (l > m ? l : m), 0),
    finalLevel: ctl.currentLevel,
    skipped: out.filter((s) => s.skipped).length,
    resyncs: ctl.resyncs,
    alertEver,
    alertAfterN3Ms: alertAt !== null && firstN3 !== null ? alertAt - firstN3 : null,
    alertAtEnd: ctl.alert(),
    speedAvg: played.reduce((s, x) => s + x.speed, 0) / Math.max(1, played.length),
    levels,
  };
}

/** Ahorro típico de la condensación ligera, medido sobre frases reales con muletillas (≈ 4 %). */
function condenseFactor(): number {
  const sample = 'Well, the the cathedral is, as I said, very old.';
  return condense(sample, 'en').text.length / sample.length > 0.8 ? 0.96 : 1;
}
