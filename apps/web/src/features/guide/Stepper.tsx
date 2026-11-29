'use client';

import { cn } from 'cn';
import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { EASE } from '@/components/motion/presets';

/**
 * Pasos del asistente (es una secuencia, así que van numerados). La línea de progreso crece con `scaleX`.
 * Con `onSelect`, los pasos ya disponibles se pueden tocar.
 */
export function Stepper({
  steps,
  current,
  onSelect,
  maxReachable,
}: {
  steps: readonly string[];
  current: number;
  onSelect?: (i: number) => void;
  maxReachable: number;
}) {
  return (
    <nav aria-label="Pasos" className="relative">
      <div aria-hidden className="absolute top-6 right-6 left-6 h-px bg-line">
        <motion.div
          className="h-full origin-left bg-text"
          initial={false}
          animate={{ scaleX: steps.length > 1 ? current / (steps.length - 1) : 0 }}
          transition={{ duration: 0.4, ease: EASE }}
        />
      </div>
      <ol className="relative flex justify-between">
        {steps.map((label, i) => {
          const done = i < current;
          const active = i === current;
          const reachable = i <= maxReachable;
          return (
            <li key={label} className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => onSelect?.(i)}
                disabled={!reachable || !onSelect}
                aria-current={active ? 'step' : undefined}
                aria-label={`Paso ${i + 1}: ${label}`}
                className={cn(
                  'inline-flex size-12 items-center justify-center rounded-full border-2 font-mono text-body tabular transition-colors duration-(--dur)',
                  active && 'border-text bg-text text-bg',
                  done && 'border-text bg-bg text-text',
                  !active && !done && 'border-line bg-bg text-text-muted',
                  reachable && onSelect && !active && 'hover:border-text',
                )}
              >
                {done ? <Check aria-hidden className="size-5" /> : i + 1}
              </button>
              <span className={cn('text-small', active ? 'text-text' : 'text-text-muted')}>{label}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
