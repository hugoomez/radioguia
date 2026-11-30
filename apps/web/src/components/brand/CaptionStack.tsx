'use client';

import type { CaptionLine as Line } from '@radioguia/realtime-client';
import { cn } from 'cn';
import { motion } from 'motion/react';
import { memo } from 'react';
import { EASE } from '@/components/motion/presets';
import { CaptionLine } from './CaptionLine';

/** Opacidades de la actual y las 3 anteriores (BRIEFING §9.4). */
// C20: la penúltima se lee de verdad (≈ 5,4:1 sobre --bg en oscuro, ≈ 4,2:1 en claro); antes 0,6 / 0,4 / 0,25.
const OPACITY = [1, 0.85, 0.55, 0.3];

/** Las 3 líneas anteriores a la actual, sin repetir la actual si ya es final. */
export function previousLines(current: Line | null, history: Line[], n = 3): Line[] {
  const prev = current ? history.filter((h) => h.seq !== current.seq) : history;
  return prev.slice(-n);
}

/**
 * Línea actual + 3 anteriores atenuadas; al llegar una línea nueva, las demás suben con `layout` de Motion.
 * `size` en px (móvil 28 por defecto, A−/A+ de 22 a 40; proyector 40). `live` controla aria-live de la zona.
 */
export const CaptionStack = memo(function CaptionStack({
  current,
  history,
  size = 28,
  live = 'off',
  dim = false,
  previous = 3,
  className,
  placeholder,
  currentTestId,
  accent,
}: {
  current: Line | null;
  history: Line[];
  /** px o cualquier longitud CSS (p. ej. `clamp(28px, 3.7vh, 40px)` en el proyector). */
  size?: number | string;
  live?: 'off' | 'polite';
  /** Atenuado un 20 % (reconectando). */
  dim?: boolean;
  previous?: number;
  className?: string;
  /** Qué mostrar si todavía no hay ninguna línea. */
  placeholder?: React.ReactNode;
  /** data-testid de la línea actual (el reproductor usa `caption-current`). */
  currentTestId?: string;
  /** Color (p. ej. del idioma) de una regla fina a la izquierda de la línea actual. */
  accent?: string;
}) {
  const prev = previousLines(current, history, previous);
  const lines = current ? [...prev, current] : prev;
  const empty = lines.length === 0;
  return (
    <div
      aria-live={live}
      aria-atomic={false}
      className={cn('flex flex-col justify-end gap-[0.5em] transition-opacity duration-(--dur)', className)}
      style={{
        fontSize: size,
        lineHeight: 1.28,
        opacity: dim ? 0.8 : 1,
        // La línea más antigua se desvanece por arriba en vez de cortarse en seco.
        maskImage: 'linear-gradient(to bottom, transparent 0, #000 2.2em)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 2.2em)',
      }}
    >
      {empty && placeholder ? placeholder : null}
      {lines.map((l, i) => {
        const age = lines.length - 1 - i;
        const isCurrent = current !== null && age === 0;
        return (
          <motion.div
            key={l.seq}
            layout="position"
            transition={{ layout: { duration: 0.22, ease: EASE } }}
            style={{
              opacity: OPACITY[Math.min(age, OPACITY.length - 1)],
              ...(accent && {
                paddingLeft: '0.55em',
                borderLeft: `2px solid ${isCurrent ? accent : 'transparent'}`,
                transition: 'border-color 220ms',
              }),
            }}
            data-testid={isCurrent ? currentTestId : undefined}
          >
            <CaptionLine line={l} animate={isCurrent} history={!isCurrent} />
          </motion.div>
        );
      })}
    </div>
  );
});
