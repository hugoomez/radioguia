'use client';

import { cn } from 'cn';
import { motion, useReducedMotion } from 'motion/react';
import { livePulse } from '@/components/motion/presets';

export type LiveDotState = 'live' | 'paused' | 'reconnecting';

const DEFAULT_LABEL: Record<LiveDotState, string> = {
  live: 'EN DIRECTO',
  paused: 'En pausa',
  reconnecting: 'Reconectando…',
};
const TONE: Record<LiveDotState, string> = {
  live: 'bg-signal',
  paused: 'bg-text-muted',
  reconnecting: 'bg-warn',
};
const TEXT: Record<LiveDotState, string> = {
  live: 'text-signal',
  paused: 'text-text-muted',
  reconnecting: 'text-warn',
};

/**
 * Punto de estado: coral con anillo pulsante (1,6 s) en directo, gris quieto en pausa, ámbar con parpadeo lento
 * al reconectar. `label` se traduce fuera (oyente); `label={null}` deja solo el punto (con nombre accesible).
 */
export function LiveDot({
  state = 'live',
  label,
  size = 'md',
  className,
}: {
  state?: LiveDotState;
  label?: string | null;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const reduced = useReducedMotion();
  const text = label === undefined ? DEFAULT_LABEL[state] : label;
  const dot = size === 'lg' ? 'size-3.5' : 'size-2.5';
  return (
    <span
      data-state={state}
      className={cn(
        'inline-flex items-center gap-2 font-semibold tracking-[0.04em]',
        size === 'lg' ? 'text-title' : 'text-small',
        TEXT[state],
        className,
      )}
    >
      <span className={cn('relative inline-flex shrink-0', dot)} aria-hidden={text ? true : undefined}>
        {state === 'live' && !reduced ? (
          <motion.span
            className={cn('absolute inset-0 rounded-full', TONE[state])}
            initial={{ scale: 1, opacity: 0.55 }}
            animate={{ scale: 2.6, opacity: 0 }}
            transition={livePulse}
          />
        ) : null}
        <motion.span
          className={cn('relative inline-flex rounded-full', dot, TONE[state])}
          animate={state === 'reconnecting' && !reduced ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
          transition={
            state === 'reconnecting' && !reduced
              ? { duration: 2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }
              : { duration: 0.12 }
          }
        />
      </span>
      {text ? <span>{text}</span> : <span className="sr-only">{DEFAULT_LABEL[state]}</span>}
    </span>
  );
}
