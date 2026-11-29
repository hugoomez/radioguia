// Inicio real del audio de cada segmento en la pista tr-{lang} recibida (plan B §B08.2–3).
// Se trabaja con la envolvente de energía: una muestra (RMS) cada 10 ms con su hora de llegada.

export interface EnvelopePoint {
  /** Hora de pared (ms) a la que llegó la trama. */
  t: number;
  /** Energía en dBFS (−Infinity si es silencio digital). */
  db: number;
}

export function rmsDb(pcm: Int16Array): number {
  if (pcm.length === 0) return Number.NEGATIVE_INFINITY;
  let sum = 0;
  for (const s of pcm) sum += s * s;
  const rms = Math.sqrt(sum / pcm.length) / 32768;
  return rms > 0 ? 20 * Math.log10(rms) : Number.NEGATIVE_INFINITY;
}

export interface OnsetOptions {
  /** Umbral de voz (dBFS). */
  thresholdDb?: number;
  /** Silencio mínimo antes de un inicio (ms). */
  minSilenceMs?: number;
  /** Duración mínima con voz para aceptar el inicio (ms). */
  minVoiceMs?: number;
}

/** Instantes en que empieza la voz tras al menos `minSilenceMs` de silencio. */
export function detectOnsets(env: readonly EnvelopePoint[], o: OnsetOptions = {}): number[] {
  const th = o.thresholdDb ?? -45;
  const minSilence = o.minSilenceMs ?? 120;
  const minVoice = o.minVoiceMs ?? 40;
  const onsets: number[] = [];
  // El principio de la grabación cuenta como silencio.
  let inVoice = false;
  let silenceStart = env[0]?.t ?? 0;
  let candidate: number | null = null;
  for (const p of env) {
    const voiced = p.db > th;
    if (inVoice) {
      if (!voiced) {
        inVoice = false;
        silenceStart = p.t;
      }
      continue;
    }
    if (!voiced) {
      candidate = null; // un chasquido más corto que minVoice no cuenta; el silencio sigue
      continue;
    }
    if (p.t - silenceStart < minSilence && candidate === null) {
      // Hueco demasiado corto: es la misma frase.
      inVoice = true;
      continue;
    }
    candidate ??= p.t;
    if (p.t - candidate >= minVoice - 10) {
      onsets.push(candidate);
      candidate = null;
      inVoice = true;
    }
  }
  return onsets;
}

/** ¿Hay voz en `t` (± `tolMs`)? Para segmentos pegados al anterior, que no tienen silencio delante. */
export function voicedAt(env: readonly EnvelopePoint[], t: number, tolMs = 40, thresholdDb = -45): boolean {
  return env.some((p) => Math.abs(p.t - t) <= tolMs && p.db > thresholdDb);
}

export interface PlannedSegment {
  seq: number;
  /** Inicio previsto en el reloj local (plannedStartMs del worker + desfase de reloj). */
  expectedStart: number;
}

export type OnsetMethod = 'onset' | 'contiguous' | 'planned';

export interface MatchedOnset {
  seq: number;
  start: number;
  method: OnsetMethod;
}

/**
 * Empareja cada segmento con su inicio real:
 *  - `onset`: el primer arranque de voz tras silencio en [previsto − 400, previsto + 2000] ms;
 *  - `contiguous`: sin silencio delante (va pegado al anterior) pero hay voz en el instante previsto;
 *  - `planned`: no se detecta; se usa el previsto (se cuenta aparte en el informe).
 */
export function matchOnsets(
  segments: readonly PlannedSegment[],
  env: readonly EnvelopePoint[],
  o: OnsetOptions & { beforeMs?: number; afterMs?: number } = {},
): MatchedOnset[] {
  const onsets = detectOnsets(env, o);
  const before = o.beforeMs ?? 400;
  const after = o.afterMs ?? 2000;
  const used = new Set<number>();
  const sorted = [...segments].sort((a, b) => a.expectedStart - b.expectedStart);
  return sorted.map((s) => {
    const hit = onsets.find((t, i) => !used.has(i) && t >= s.expectedStart - before && t <= s.expectedStart + after);
    if (hit !== undefined) {
      used.add(onsets.indexOf(hit));
      return { seq: s.seq, start: hit, method: 'onset' as const };
    }
    if (voicedAt(env, s.expectedStart, 40, o.thresholdDb)) {
      return { seq: s.seq, start: s.expectedStart, method: 'contiguous' as const };
    }
    return { seq: s.seq, start: s.expectedStart, method: 'planned' as const };
  });
}

/**
 * Retraso de la voz original: alinea la envolvente del WAV enviado con la recibida por correlación (log-energía en
 * rejilla de 10 ms). `sentStartMs` = hora a la que fake-guide empezó a publicar. Devuelve el desfase (ms) o null.
 */
export function correlateDelay(
  sentDb: readonly number[],
  received: readonly EnvelopePoint[],
  sentStartMs: number,
  maxDelayMs = 2000,
): number | null {
  if (sentDb.length === 0 || received.length === 0) return null;
  const grid = new Map<number, number>();
  for (const p of received) {
    const i = Math.round((p.t - sentStartMs) / 10);
    if (i >= 0) grid.set(i, Number.isFinite(p.db) ? p.db : -90);
  }
  const floor = (v: number) => (Number.isFinite(v) ? Math.max(v, -90) : -90);
  const n = Math.min(sentDb.length, 3000);
  let best: { k: number; score: number } | null = null;
  for (let k = 0; k <= maxDelayMs / 10; k++) {
    let sxy = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let syy = 0;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const y = grid.get(i + k);
      if (y === undefined) continue;
      const x = floor(sentDb[i] ?? -90);
      sxy += x * y;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      m += 1;
    }
    if (m < 50) continue;
    const cov = sxy - (sx * sy) / m;
    const den = Math.sqrt((sxx - (sx * sx) / m) * (syy - (sy * sy) / m));
    const score = den > 0 ? cov / den : 0;
    if (!best || score > best.score) best = { k, score };
  }
  return best && best.score > 0.3 ? best.k * 10 : null;
}

/** Envolvente (dB cada 10 ms) de un PCM mono. */
export function envelopeDb(samples: Int16Array, sampleRate: number): number[] {
  const step = Math.round(sampleRate / 100);
  const out: number[] = [];
  for (let i = 0; i + step <= samples.length; i += step) out.push(rmsDb(samples.subarray(i, i + step)));
  return out;
}
