// Ventana móvil (por defecto 60 s) para p50/p95/máximo del retraso (BRIEFING §6.4 `lagP50Ms`/`lagP95Ms`).
// Percentil por rango más cercano sobre las muestras dentro de la ventana. Reloj inyectable.

export interface RollingWindowOptions {
  windowMs?: number;
  now?: () => number;
}

export class RollingWindow {
  private samples: { at: number; v: number }[] = [];
  private readonly windowMs: number;
  private readonly now: () => number;
  /** Totales desde el principio (para el resumen de la sesión). */
  private allMax = 0;
  private allCount = 0;
  private readonly all: number[] = [];

  constructor(opts: RollingWindowOptions = {}) {
    this.windowMs = opts.windowMs ?? 60_000;
    this.now = opts.now ?? Date.now;
  }

  add(v: number): void {
    this.samples.push({ at: this.now(), v });
    this.all.push(v);
    this.allCount += 1;
    this.allMax = Math.max(this.allMax, v);
    this.prune();
  }

  private prune(): void {
    const from = this.now() - this.windowMs;
    let i = 0;
    while (i < this.samples.length && (this.samples[i]?.at ?? 0) < from) i++;
    if (i > 0) this.samples = this.samples.slice(i);
  }

  private sorted(values: number[]): number[] {
    return [...values].sort((a, b) => a - b);
  }

  /** Percentil `p` (0–100) de la ventana; 0 si está vacía. */
  percentile(p: number): number {
    this.prune();
    return percentile(this.sorted(this.samples.map((s) => s.v)), p);
  }

  get count(): number {
    this.prune();
    return this.samples.length;
  }

  max(): number {
    this.prune();
    return this.samples.reduce((m, s) => Math.max(m, s.v), 0);
  }

  /** Sobre toda la sesión, no solo la ventana. */
  total(): { count: number; p50: number; p95: number; max: number } {
    const s = this.sorted(this.all);
    return { count: this.allCount, p50: percentile(s, 50), p95: percentile(s, 95), max: this.allMax };
  }
}

/** Percentil por rango más cercano sobre un array YA ordenado. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? 0;
}
