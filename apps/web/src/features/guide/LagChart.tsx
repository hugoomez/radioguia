'use client';

import type { TargetLang, Timeline } from '@radioguia/contracts';
import { useRef, useState } from 'react';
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

/**
 * Trazo por idioma: el color del idioma NO basta para distinguir las series (validador de dataviz: English y
 * Français a ΔE 2 con deuteranopía y 12 con visión normal). Segunda codificación fija por idioma.
 */
export const DASH: Record<TargetLang, string | undefined> = {
  en: undefined,
  fr: '7 4',
  de: '2 4',
  it: '10 3 2 3',
  pt: '4 2',
};

/** Coloca las etiquetas del final de las líneas sin solaparse (mínimo `gap` px entre ellas). */
export function spreadLabels(ys: number[], gap: number, min: number, max: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = new Array<number>(ys.length);
  let prev = Number.NEGATIVE_INFINITY;
  for (const o of order) {
    const y = Math.min(max, Math.max(min, o.y, prev + gap));
    out[o.i] = y;
    prev = y;
  }
  return out;
}

const W = 720;
const H = 240;
const PAD = { l: 44, r: 96, t: 14, b: 28 };

/**
 * Retraso por idioma en el tiempo: una línea por idioma (color + trazo propio + nombre al final), la franja
 * < 2,5 s marcada, ejes mínimos y, al pasar el puntero, una cruz con el valor de cada idioma en ese instante.
 * Sin librería de gráficos. La tabla p50/p95 de la pantalla es su vista en tabla.
 */
export function LagChart({ series }: { series: LagSeries }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverT, setHoverT] = useState<number | null>(null);
  const langs = Object.keys(series) as TargetLang[];
  const all = langs.flatMap((l) => series[l] ?? []);
  if (all.length < 2) return null;
  const tMax = Math.max(...all.map((p) => p.t));
  const yMax = Math.max(4000, Math.ceil(Math.max(...all.map((p) => p.lagMs)) / 1000) * 1000);
  const x = (t: number) => PAD.l + (t / tMax) * (W - PAD.l - PAD.r);
  const y = (ms: number) => PAD.t + (1 - ms / yMax) * (H - PAD.t - PAD.b);
  const ticks = Array.from({ length: yMax / 1000 + 1 }, (_, i) => i * 1000);
  const labelY = spreadLabels(
    langs.map((l) => y((series[l] ?? []).at(-1)?.lagMs ?? 0)),
    16,
    PAD.t + 6,
    H - PAD.b - 4,
  );
  const at = (l: TargetLang, t: number) =>
    (series[l] ?? []).reduce<{ t: number; lagMs: number } | null>(
      (best, p) => (!best || Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best),
      null,
    );
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const t = ((px - PAD.l) / (W - PAD.l - PAD.r)) * tMax;
    setHoverT(t < 0 || t > tMax ? null : t);
  };
  const tipX = hoverT == null ? 0 : x(hoverT);
  return (
    <figure className="relative flex flex-col gap-3">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none"
        role="img"
        aria-label="Retraso de la traducción por idioma a lo largo del tour"
        onPointerMove={onMove}
        onPointerLeave={() => setHoverT(null)}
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
        {langs.map((l, i) => {
          const pts = series[l] ?? [];
          const end = pts.at(-1);
          return (
            <g key={l}>
              <polyline
                points={pts.map((p) => `${x(p.t).toFixed(1)},${y(p.lagMs).toFixed(1)}`).join(' ')}
                fill="none"
                stroke={langColor(l)}
                strokeWidth={2}
                strokeDasharray={DASH[l]}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {end ? (
                <>
                  <circle
                    cx={x(end.t)}
                    cy={y(end.lagMs)}
                    r={3.5}
                    fill={langColor(l)}
                    stroke="var(--bg)"
                    strokeWidth={2}
                  />
                  <text x={W - PAD.r + 10} y={(labelY[i] ?? 0) + 4} className="fill-text text-[12px]">
                    {endonym(l)}
                  </text>
                </>
              ) : null}
            </g>
          );
        })}
        {hoverT != null ? (
          <g pointerEvents="none">
            <line x1={tipX} x2={tipX} y1={PAD.t} y2={H - PAD.b} stroke="var(--text-muted)" strokeWidth={1} />
            {langs.map((l) => {
              const p = at(l, hoverT);
              return p ? (
                <circle
                  key={l}
                  cx={x(p.t)}
                  cy={y(p.lagMs)}
                  r={4}
                  fill={langColor(l)}
                  stroke="var(--bg)"
                  strokeWidth={2}
                />
              ) : null;
            })}
          </g>
        ) : null}
      </svg>
      {hoverT != null ? (
        <div
          role="status"
          className="pointer-events-none absolute top-0 rounded-md border border-line bg-surface px-3 py-2 text-small shadow-card"
          style={{
            left: `${(tipX / W) * 100}%`,
            transform: tipX > W / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
          }}
        >
          <p className="font-mono text-text-muted tabular">{Math.round(hoverT)} s</p>
          {langs.map((l) => {
            const p = at(l, hoverT);
            return (
              <p key={l} className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: langColor(l) }} />
                  {endonym(l)}
                </span>
                <span className="font-mono text-text tabular">{formatLag(p?.lagMs)}</span>
              </p>
            );
          })}
        </div>
      ) : null}
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-small text-text-muted">
        {langs.map((l) => {
          const pts = series[l] ?? [];
          const avg = pts.reduce((s, p) => s + p.lagMs, 0) / Math.max(1, pts.length);
          return (
            <span key={l} className="inline-flex items-center gap-2">
              <svg aria-hidden width="20" height="6">
                <line x1="1" x2="19" y1="3" y2="3" stroke={langColor(l)} strokeWidth={2} strokeDasharray={DASH[l]} />
              </svg>
              <span lang={l}>{endonym(l)}</span>
              <span className="font-mono tabular">media {formatLag(avg)}</span>
            </span>
          );
        })}
        <span className="inline-flex items-center gap-2">
          <span aria-hidden className="h-3 w-5 rounded-[2px] bg-ok/15" /> por debajo de 2,5 s
        </span>
      </figcaption>
    </figure>
  );
}
