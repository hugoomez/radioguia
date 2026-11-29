'use client';

import type { Lang } from '@radioguia/contracts';
import { cn } from 'cn';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { listenerSpring } from '@/components/motion/presets';
import { endonym, langColor } from './format';

export interface Ring {
  lang: Lang;
  listeners: number;
}

const VIEW = 200;
const MAX_R = 96;

/** Radio logarítmico: base + k·log2(1 + oyentes), acotado al lienzo. */
export function ringRadius(listeners: number, base = 22, k = 14): number {
  return Math.min(MAX_R, base + k * Math.log2(1 + Math.max(0, listeners)));
}

/** Radios de varios anillos: logarítmicos y separados al menos `gap` para que ninguno tape a otro. */
export function ringRadii(rings: Ring[], base = 22, k = 14, gap = 9): number[] {
  const order = rings.map((r, i) => ({ i, r: ringRadius(r.listeners, base, k) })).sort((a, b) => a.r - b.r);
  const out = new Array<number>(rings.length);
  let prev = -Infinity;
  for (const o of order) {
    const r = Math.min(MAX_R, Math.max(o.r, prev + gap));
    out[o.i] = r;
    prev = r;
  }
  return out;
}

/**
 * Anillos concéntricos, uno por idioma y de su color; crecen con los oyentes (spring) y emiten un pulso cuando
 * entra uno nuevo. Con 0 oyentes, el anillo es discontinuo. Decorativo: el número va en texto al lado.
 */
export function SignalRings({
  rings,
  size = 200,
  base,
  k,
  className,
}: {
  rings: Ring[];
  size?: number;
  base?: number;
  k?: number;
  className?: string;
}) {
  const label = rings.map((r) => `${endonym(r.lang)}: ${r.listeners}`).join(', ');
  const radii = ringRadii(rings, base, k);
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      role="img"
      aria-label={label}
      className={cn('overflow-visible', className)}
    >
      {rings.map((r, i) => (
        <RingCircle key={r.lang} ring={r} radius={radii[i] ?? MAX_R} />
      ))}
    </svg>
  );
}

function RingCircle({ ring, radius }: { ring: Ring; radius: number }) {
  const reduced = useReducedMotion();
  const prev = useRef(ring.listeners);
  const [pulse, setPulse] = useState(0);
  useEffect(() => {
    if (ring.listeners > prev.current) setPulse((p) => p + 1);
    prev.current = ring.listeners;
  }, [ring.listeners]);
  const color = langColor(ring.lang);
  const empty = ring.listeners === 0;
  const c = VIEW / 2;
  // Se anima la escala (transform) de un círculo de radio máximo, nunca el atributo r.
  return (
    <g>
      <motion.circle
        cx={c}
        cy={c}
        r={MAX_R}
        fill="none"
        stroke={color}
        strokeWidth={(2.5 * MAX_R) / radius}
        strokeDasharray={empty ? `${(6 * MAX_R) / radius} ${(8 * MAX_R) / radius}` : undefined}
        strokeOpacity={empty ? 0.6 : 1}
        style={{ transformOrigin: `${c}px ${c}px`, transformBox: 'view-box' }}
        initial={false}
        animate={{ scale: radius / MAX_R }}
        transition={reduced ? { duration: 0 } : listenerSpring}
      />
      <AnimatePresence>
        {pulse > 0 && !reduced ? (
          <motion.circle
            key={pulse}
            cx={c}
            cy={c}
            r={MAX_R}
            fill="none"
            stroke={color}
            strokeWidth={(2 * MAX_R) / radius}
            style={{ transformOrigin: `${c}px ${c}px`, transformBox: 'view-box' }}
            initial={{ scale: radius / MAX_R, opacity: 0.7 }}
            animate={{ scale: Math.min(1.15, (radius + 26) / MAX_R), opacity: 0 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        ) : null}
      </AnimatePresence>
    </g>
  );
}
