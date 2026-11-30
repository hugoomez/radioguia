'use client';

import type { LaneState } from '@radioguia/realtime-client';
import { cn } from 'cn';
import { memo, type ReactNode } from 'react';
import { CaptionStack } from './CaptionStack';
import { endonym, langColor } from './format';
import { LagMeter } from './LagMeter';

/**
 * Carril del proyector como columna de programa de mano: sin caja, una regla de 4 px del color del idioma, el
 * nombre del idioma grande en Instrument Serif (el español en cursiva, con "voz original" en piedra) y los
 * oyentes como numeral en mono sobre la misma línea base; debajo, el medidor de retraso y los subtítulos 40/52.
 * Memorizado: un parcial de otro idioma no re-renderiza este carril.
 */
export const CaptionLane = memo(function CaptionLane({
  lane,
  aside,
  originalLabel = 'voz original',
  listenersLabel = (n: number) => (n === 1 ? 'oyente' : 'oyentes'),
  captionSize = 40,
  className,
  testId,
}: {
  lane: LaneState;
  /** Contenido extra junto al medidor (p. ej. la sparkline del retraso). */
  aside?: ReactNode;
  originalLabel?: string;
  /** Palabra que acompaña al numeral de oyentes. */
  listenersLabel?: (n: number) => string;
  captionSize?: number | string;
  className?: string;
  testId?: string;
}) {
  const source = lane.lang === 'es';
  return (
    <section
      aria-label={endonym(lane.lang)}
      data-testid={testId}
      className={cn('flex min-h-0 min-w-0 flex-col', className)}
    >
      <div className="h-1 w-full" style={{ background: langColor(lane.lang) }} />
      <header className="flex flex-col gap-3 pt-5 pb-5">
        {/* El endónimo nunca se trunca ("Espa…"): con 3 cifras de oyentes, la cifra baja a la línea siguiente (C20). */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2
            lang={lane.lang}
            className={cn(
              'min-w-0 font-display text-[clamp(40px,5.6vh,64px)] leading-none text-text',
              source && 'italic',
            )}
          >
            {endonym(lane.lang)}
          </h2>
          <p className="flex shrink-0 items-baseline gap-2">
            <span className="font-mono text-[clamp(28px,3.4vh,40px)] leading-none text-text tabular">
              {lane.listeners}
            </span>
            <span className="text-small text-text-muted">{listenersLabel(lane.listeners)}</span>
          </p>
        </div>
        <div className="flex min-h-7 items-center justify-between gap-3">
          {source ? (
            <span className="font-display text-[clamp(20px,2.4vh,26px)] text-stone italic">{originalLabel}</span>
          ) : (
            <LagMeter lagMs={lane.status?.lagMs ?? null} size="md" />
          )}
          {aside}
        </div>
      </header>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <CaptionStack
          current={lane.current}
          history={lane.history}
          size={captionSize}
          className="absolute inset-x-0 top-0 bottom-2"
        />
      </div>
    </section>
  );
});
