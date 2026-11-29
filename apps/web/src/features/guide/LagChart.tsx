'use client';

import type { TargetLang, Timeline } from '@radioguia/contracts';
import { endonym, formatLag, langColor } from '@/components/brand';

export type LagSeries = Partial<Record<TargetLang, { t: number; lagMs: number }[]>>;

/** Serie de retraso por idioma a partir de los `status` de una línea de tiempo (1 por segundo). */
export function seriesFromTimeline(tl: Timeline): LagSeries {
  const out: LagSeries = {};
  for (const e of tl.entries) {
    if (e.message.type !== 'status') continue;
    for (const [lang, st] of Object.entries(e.message.langs) as [TargetLang, { lagMs: number } | undefined][]) {
      if (!st || st.lagMs <= 0) continue;
      const list = out[lang] ?? [];
      list.push({ t: e.atMs / 1000, lagMs: st.lagMs });
      out[lang] = list;
    }
  }
  return out;
}

const W = 640;
const H = 220;
const PAD = { l: 44, r: 12, t: 12, b: 28 };

/**
 * Retraso por idioma en el tiempo: una línea SVG por idioma de su color, la franja verde (< 2,5 s) marcada y ejes
 * mínimos. Sin librería de gráficos.
 */
export function LagChart({ series }: { series: LagSeries }) {
  const langs = Object.keys(series) as TargetLang[];
  const all = langs.flatMap((l) => series[l] ?? []);
  if (all.length < 2) return null;
  const tMax = Math.max(...all.map((p) => p.t));
  const yMax = Math.max(4000, Math.ceil(Math.max(...all.map((p) => p.lagMs)) / 1000) * 1000);
  const x = (t: number) => PAD.l + (t / tMax) * (W - PAD.l - PAD.r);
  const y = (ms: number) => PAD.t + (1 - ms / yMax) * (H - PAD.t - PAD.b);
  const ticks = Array.from({ length: yMax / 1000 + 1 }, (_, i) => i * 1000);
  return (
    <figure className="flex flex-col gap-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label="Retraso de la traducción por idioma a lo largo del tour"
      >
        <rect x={PAD.l} y={y(2500)} width={W - PAD.l - PAD.r} height={y(0) - y(2500)} fill="var(--ok)" opacity={0.08} />
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="fill-text-muted font-mono text-[11px]">
              {v / 1000} s
            </text>
          </g>
        ))}
        <text x={W - PAD.r} y={H - 6} textAnchor="end" className="fill-text-muted font-mono text-[11px]">
          {Math.round(tMax)} s
        </text>
        <text x={PAD.l} y={H - 6} className="fill-text-muted font-mono text-[11px]">
          0 s
        </text>
        {langs.map((l) => (
          <polyline
            key={l}
            points={(series[l] ?? []).map((p) => `${x(p.t).toFixed(1)},${y(p.lagMs).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={langColor(l)}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-small text-text-muted">
        {langs.map((l) => {
          const pts = series[l] ?? [];
          const avg = pts.reduce((s, p) => s + p.lagMs, 0) / Math.max(1, pts.length);
          return (
            <span key={l} className="inline-flex items-center gap-2">
              <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: langColor(l) }} />
              <span lang={l}>{endonym(l)}</span>
              <span className="font-mono tabular">media {formatLag(avg)}</span>
            </span>
          );
        })}
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-3 w-4 rounded-[2px] bg-ok/15" /> por debajo de 2,5 s
        </span>
      </figcaption>
    </figure>
  );
}
