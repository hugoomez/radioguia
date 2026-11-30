'use client';

import type { StatusEvent } from '@radioguia/contracts';
import type { LaneState } from '@radioguia/realtime-client';
import { CostTicker, formatLag, QrPanel } from '@/components/brand';
import { P } from './copy';

/** p95 global: el peor p95 de los idiomas de destino que tienen datos. */
export function globalP95(session: StatusEvent | null): number | null {
  const vals = Object.values(session?.langs ?? {})
    .map((l) => l?.lagP95Ms)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  return vals.length ? Math.max(...vals) : null;
}

/**
 * Pie del directo: un filete de lado a lado y, debajo, los datos escritos como una frase en Instrument Serif con
 * numerales mono ("11 oyentes en 3 idiomas; la traducción llega con 2,4 s de retraso"). El coste es el
 * protagonista a la derecha, junto al QR.
 */
export function StatsBar({
  lanes,
  listenersTotal,
  session,
  joinCode,
  joinUrl,
  showQr,
}: {
  lanes: LaneState[];
  listenersTotal: number;
  session: StatusEvent | null;
  joinCode: string;
  joinUrl: string;
  showQr: boolean;
}) {
  const targets = lanes.filter((l) => l.lang !== 'es').length;
  const p95 = globalP95(session);
  const n = 'font-sans font-mono not-italic text-text tabular';
  return (
    <footer className="mt-6 flex items-end justify-between gap-10 border-t border-line pt-6">
      <p className="max-w-[60ch] font-display text-[clamp(26px,3vh,34px)] leading-[1.2] text-text-muted">
        <span className={n}>{listenersTotal}</span> {P.listeners(listenersTotal)} en{' '}
        <span className={n}>{targets}</span> {P.languages(targets)}
        {p95 != null ? (
          <>
            ; la traducción llega con <span className={n}>{formatLag(p95)}</span> de retraso
          </>
        ) : null}
        .
      </p>
      <div className="flex items-end gap-10">
        <div className="flex flex-col items-end gap-2" data-testid="projector-cost">
          <CostTicker usd={session?.costUsd ?? 0} className="text-[clamp(56px,6.6vh,72px)] leading-none text-text" />
          <span className="font-display text-[clamp(20px,2.4vh,26px)] text-stone italic">{P.costLabel}</span>
        </div>
        {showQr && joinUrl ? (
          <QrPanel
            variant="corner"
            joinCode={joinCode}
            joinUrl={joinUrl}
            layoutId="projector-qr"
            qrSize="11vh"
            testId="projector-qr"
          />
        ) : null}
      </div>
    </footer>
  );
}
