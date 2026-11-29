// Objetivos medibles de BRIEFING §8.5 (criterio de aceptación de M2), por idioma.
export const THRESHOLDS = {
  p50Ms: 2000,
  p95Ms: 3000,
  maxMs: 6000,
  /** Segmentos descartados (`skipped`) en %. */
  skippedPct: 3,
  speedAvg: 1.15,
  /** Voz original (español) hasta el oyente. */
  originalVoiceMs: 500,
} as const;

export type ThresholdKey = keyof typeof THRESHOLDS;
