/** Banco de retraso p50/p95 (B08) y escucha de pistas (B05). Dueño: B (ver docs/plans/ownership.json). */
export const packageName = '@radioguia/latency' as const;
export { type ListenOptions, listen } from './listen';
export { concatPcm, encodeWav } from './wav';
