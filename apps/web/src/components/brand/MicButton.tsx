'use client';

import { cn } from 'cn';
import { Mic, MicOff, TriangleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';

export type MicButtonState = 'on' | 'muted' | 'disabled' | 'error';

const SIZE = 120;
const STROKE = 6;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/**
 * Botón del micrófono del guía (120 px). El anillo exterior es el nivel de voz (VU): se actualiza en cada
 * requestAnimationFrame con suavizado, leyendo `level` (0..1, ~30 Hz) sin re-renderizar el botón.
 * Toque = silenciar / activar (`aria-pressed` = silenciado).
 */
export function MicButton({
  level,
  state,
  onToggle,
  label = 'Silenciar micrófono',
  className,
}: {
  level: number;
  state: MicButtonState;
  onToggle?: () => void;
  label?: string;
  className?: string;
}) {
  const ring = useRef<SVGCircleElement>(null);
  const target = useRef(0);
  target.current = state === 'on' ? Math.max(0, Math.min(1, level)) : 0;

  // El bucle se duerme cuando el anillo llega a su objetivo (micro silenciado, silencio largo) y se despierta con
  // el siguiente nivel: no gasta 60–120 fotogramas por segundo durante toda la visita sin mover nada (C20).
  const wake = useRef<() => void>(() => {});
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    let painted = -1;
    const tick = () => {
      // Sube rápido, baja despacio (como un VU de verdad).
      const t = target.current;
      shown += (t - shown) * (t > shown ? 0.5 : 0.12);
      const settled = Math.abs(t - shown) < 0.002;
      if (settled) shown = t;
      const offset = Math.round(C * (1 - shown) * 10) / 10;
      if (ring.current && offset !== painted) {
        ring.current.style.strokeDashoffset = String(offset);
        painted = offset;
      }
      raf = settled ? 0 : requestAnimationFrame(tick);
    };
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    wake.current();
    return () => {
      cancelAnimationFrame(raf);
      wake.current = () => {};
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: level y state solo despiertan el bucle, que lee target.
  useEffect(() => wake.current(), [level, state]);

  const muted = state === 'muted';
  const Icon = state === 'error' ? TriangleAlert : muted ? MicOff : Mic;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={state === 'disabled'}
      aria-pressed={muted}
      aria-label={label}
      data-state={state}
      className={cn(
        'group relative inline-flex size-[120px] shrink-0 items-center justify-center rounded-full transition-transform duration-(--dur-fast) ease-signal active:scale-[0.97] disabled:cursor-not-allowed',
        className,
      )}
    >
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="absolute inset-0 -rotate-90"
        aria-hidden
      >
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--line)" strokeWidth={STROKE} />
        <circle
          ref={ring}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={R}
          fill="none"
          stroke={state === 'error' ? 'var(--bad)' : 'var(--signal)'}
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C}
        />
      </svg>
      <span
        className={cn(
          'relative inline-flex size-[96px] items-center justify-center rounded-full transition-colors duration-(--dur) ease-signal',
          state === 'on' && 'bg-signal text-on-signal',
          muted && 'bg-surface-2 text-text',
          state === 'disabled' && 'bg-surface-2 text-text-muted opacity-60',
          state === 'error' && 'border-2 border-bad bg-surface text-bad',
        )}
      >
        <Icon className="size-10" strokeWidth={1.75} />
      </span>
    </button>
  );
}
