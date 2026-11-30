'use client';

import type { LaneState } from '@radioguia/realtime-client';
import { motion } from 'motion/react';
import { memo, useEffect, useRef, useState } from 'react';
import { CaptionLane, lagLevel } from '@/components/brand';
import { EASE } from '@/components/motion/presets';
import { P } from './copy';

const WINDOW = 60; // muestras (1 por segundo del status)
const STROKE = { idle: 'var(--line)', ok: 'var(--ok)', warn: 'var(--warn)', bad: 'var(--bad)' } as const;

/** Mini gráfico SVG del retraso de los últimos 60 s (una muestra por cada status, ~1 Hz). */
export function Sparkline({
  samples,
  width = 120,
  height = 28,
}: {
  samples: number[];
  width?: number;
  height?: number;
}) {
  if (samples.length < 2) return <svg aria-hidden width={width} height={height} />;
  const max = Math.max(4500, ...samples);
  const step = width / (WINDOW - 1);
  const offset = WINDOW - samples.length;
  const pts = samples.map(
    (v, i) => `${((offset + i) * step).toFixed(1)},${(height - (v / max) * (height - 2) - 1).toFixed(1)}`,
  );
  const last = samples[samples.length - 1] ?? 0;
  const greenY = height - (2500 / max) * (height - 2) - 1;
  return (
    <svg aria-hidden width={width} height={height} className="overflow-visible">
      <line x1={0} x2={width} y1={greenY} y2={greenY} stroke="var(--line)" strokeDasharray="2 3" />
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={STROKE[lagLevel(last)]}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Historial de retraso de un carril: añade una muestra cada vez que llega un status nuevo. */
function useLagHistory(lagMs: number | undefined, tick: unknown): number[] {
  const [samples, setSamples] = useState<number[]>([]);
  const last = useRef<unknown>(null);
  useEffect(() => {
    if (lagMs == null || tick === last.current) return;
    last.current = tick;
    setSamples((s) => [...s.slice(-(WINDOW - 1)), lagMs]);
  }, [lagMs, tick]);
  return samples;
}

/**
 * Carril del proyector con su sparkline. Envuelto en `lane-{lang}` (selector del humo de la fase común) y con
 * `projector-lane-{lang}` (plan C §3.2). Memorizado: solo se repinta si cambia su carril.
 */
export const ProjectorLane = memo(function ProjectorLane({
  lane,
  tick,
  index,
}: {
  lane: LaneState;
  /** Marca del último status (para la sparkline). */
  tick: unknown;
  index: number;
}) {
  const samples = useLagHistory(lane.status?.lagMs, tick);
  return (
    <motion.div
      data-testid={`lane-${lane.lang}`}
      className={`flex min-h-0 min-w-0 ${index > 0 ? 'border-l border-line pl-8' : ''} ${index < 3 ? 'pr-8' : ''}`}
      initial={{ opacity: 0, y: 48 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE, delay: 0.25 + index * 0.08 }}
    >
      <CaptionLane
        lane={lane}
        testId={`projector-lane-${lane.lang}`}
        captionSize="clamp(28px, 3.7vh, 40px)"
        originalLabel={P.original}
        listenersLabel={(n) => P.listeners(n)}
        aside={
          lane.lang === 'es' ? null : (
            <span className="hidden min-[1600px]:block">
              <Sparkline samples={samples} />
            </span>
          )
        }
        className="flex-1"
      />
    </motion.div>
  );
});
