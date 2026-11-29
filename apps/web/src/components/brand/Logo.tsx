'use client';

import { cn } from 'cn';
import { motion, useReducedMotion } from 'motion/react';
import { EASE } from '@/components/motion/presets';

const ARCS = [
  'M3.37 9.24 A4 4 0 0 1 5.76 11.63',
  'M4.74 5.48 A8 8 0 0 1 9.52 10.26',
  'M6.10 1.72 A12 12 0 0 1 13.28 8.90',
] as const;

/**
 * Wordmark "Radioguía" en Instrument Serif: la tilde de la í son tres arcos de señal que salen del punto.
 * `animated`: los arcos se dibujan en 600 ms al montar (sin animación con movimiento reducido). En --stone: el coral queda para EN DIRECTO.
 */
export function Logo({ animated = false, className }: { animated?: boolean; className?: string }) {
  const reduced = useReducedMotion();
  const draw = animated && !reduced;
  return (
    <span
      role="img"
      aria-label="Radioguía"
      className={cn('inline-flex items-baseline font-display text-[1.75rem] leading-none text-text', className)}
    >
      <span aria-hidden>Radiogu</span>
      <span aria-hidden className="relative inline-block">
        {'ı'}
        <svg
          aria-hidden
          viewBox="0 0 14 14"
          className="absolute bottom-[0.86em] left-[0.04em] h-[0.5em] w-[0.5em] overflow-visible"
          fill="none"
          stroke="var(--stone)"
          strokeWidth={1.6}
          strokeLinecap="round"
        >
          <circle cx="2" cy="13" r="1.4" fill="var(--stone)" stroke="none" />
          {ARCS.map((d, i) => (
            <motion.path
              key={d}
              d={d}
              initial={draw ? { pathLength: 0, opacity: 0 } : false}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.36, ease: EASE, delay: i * 0.12 }}
            />
          ))}
        </svg>
      </span>
      <span aria-hidden>a</span>
    </span>
  );
}
