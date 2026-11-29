'use client';

import type { LaneState } from '@radioguia/realtime-client';
import { cn } from 'cn';
import { memo, type ReactNode } from 'react';
import { CaptionStack } from './CaptionStack';
import { endonym, langColor } from './format';
import { LagMeter } from './LagMeter';

/**
 * Carril del proyector: línea superior de 4 px del color del idioma, endónimo, oyentes y LagMeter; cuerpo con
 * CaptionStack a 40/52. El carril de español es la voz original (sin retraso de traducción).
 * Memorizado: un parcial de otro idioma no re-renderiza este carril.
 */
export const CaptionLane = memo(function CaptionLane({
  lane,
  aside,
  originalLabel = 'voz original',
  listenersLabel = (n: number) => `${n} ${n === 1 ? 'oyente' : 'oyentes'}`,
  captionSize = 40,
  className,
  testId,
}: {
  lane: LaneState;
  /** Contenido extra bajo la cabecera (p. ej. la sparkline del retraso). */
  aside?: ReactNode;
  originalLabel?: string;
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
      className={cn('flex min-h-0 min-w-0 flex-col rounded-lg bg-surface', className)}
    >
      <div className="h-1 rounded-t-lg" style={{ background: langColor(lane.lang) }} />
      <header className="flex flex-col gap-2 px-6 pt-5 pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 lang={lane.lang} className="truncate text-title font-semibold">
            {endonym(lane.lang)}
          </h2>
          <span className="shrink-0 font-mono text-small text-text-muted tabular">
            {listenersLabel(lane.listeners)}
          </span>
        </div>
        <div className="flex min-h-7 items-center justify-between gap-3">
          {source ? (
            <span className="text-small text-text-muted">{originalLabel}</span>
          ) : (
            <LagMeter lagMs={lane.status?.lagMs ?? null} size="md" />
          )}
          {aside}
        </div>
      </header>
      <div className="relative min-h-0 flex-1 overflow-hidden px-6 pb-6">
        <CaptionStack
          current={lane.current}
          history={lane.history}
          size={captionSize}
          className="absolute inset-x-6 top-0 bottom-6"
        />
      </div>
    </section>
  );
});
