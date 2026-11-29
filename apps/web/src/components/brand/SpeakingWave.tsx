'use client';

import type { Lang } from '@radioguia/contracts';
import { cn } from 'cn';
import { motion, useReducedMotion } from 'motion/react';
import { langColor } from './format';

const BARS = [0.55, 1, 0.75, 0.9, 0.5];

/**
 * "Traducción sonando": cinco barras del color del idioma que oscilan mientras `active` y se apagan suavemente
 * (vuelven a reposo en 600 ms) cuando la cola de audio se vacía. Así el guía "ve" cuándo puede seguir.
 * Hecha a mano con Motion (solo transform) en vez del visualizador de Agents UI, que pide un color hex y no
 * acepta variables CSS (DECISIONS, C02).
 */
export function SpeakingWave({
  active,
  lang,
  label,
  className,
}: {
  active: boolean;
  lang: Lang;
  label?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <span
      role="img"
      aria-label={label ?? (active ? 'Traducción sonando' : 'En silencio')}
      data-active={active}
      className={cn('inline-flex h-6 items-center gap-[3px]', className)}
    >
      {BARS.map((peak, i) => (
        <motion.span
          // biome-ignore lint/suspicious/noArrayIndexKey: barras fijas
          key={i}
          className="h-full w-[3px] origin-center rounded-full"
          style={{ background: langColor(lang) }}
          initial={false}
          animate={
            active && !reduced
              ? { scaleY: [0.25, peak, 0.35, peak * 0.8, 0.25], opacity: 1 }
              : { scaleY: active ? peak * 0.7 : 0.18, opacity: active ? 1 : 0.45 }
          }
          transition={
            active && !reduced
              ? { duration: 0.9 + i * 0.07, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut', delay: i * 0.06 }
              : { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }
          }
        />
      ))}
    </span>
  );
}
