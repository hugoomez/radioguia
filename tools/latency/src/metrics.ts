// Cuantiles de un histograma de Prometheus en formato texto (para el TTFB del worker, `rg_tts_ttfb_ms`).
// Estimación conservadora: el límite superior del primer cubo cuyo acumulado llega al cuantil.

export interface HistogramQuantiles {
  count: number;
  p50: number;
  p95: number;
}

export function histogramQuantiles(
  text: string,
  metric: string,
  labels: Record<string, string>,
): HistogramQuantiles | null {
  const buckets: { le: number; n: number }[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith(`${metric}_bucket{`)) continue;
    const m = line.match(/^[^{]+\{([^}]*)\}\s+([0-9.eE+-]+)$/);
    if (!m || m[1] === undefined || m[2] === undefined) continue;
    const ls = Object.fromEntries(
      m[1].split(',').map((kv) => {
        const [k, v] = kv.split('=');
        return [k ?? '', (v ?? '').replace(/^"|"$/g, '')];
      }),
    );
    if (!Object.entries(labels).every(([k, v]) => ls[k] === v)) continue;
    const le = ls.le === '+Inf' ? Number.POSITIVE_INFINITY : Number(ls.le);
    buckets.push({ le, n: Number(m[2]) });
  }
  if (buckets.length === 0) return null;
  buckets.sort((a, b) => a.le - b.le);
  const count = buckets.at(-1)?.n ?? 0;
  if (count === 0) return null;
  const q = (p: number) => {
    const target = p * count;
    const b = buckets.find((x) => x.n >= target);
    const finite = buckets.filter((x) => Number.isFinite(x.le));
    return b && Number.isFinite(b.le) ? b.le : (finite.at(-1)?.le ?? 0);
  };
  return { count, p50: q(0.5), p95: q(0.95) };
}
