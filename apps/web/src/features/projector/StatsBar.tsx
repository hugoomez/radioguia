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

/** Barra inferior del directo: oyentes, idiomas, p95 global, coste acumulado y QR en la esquina. */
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
  return (
    <footer className="flex items-end justify-between gap-8 pt-6">
      <dl className="flex items-baseline gap-12 text-[clamp(22px,2.6vh,28px)]">
        <div className="flex items-baseline gap-3">
          <dt className="sr-only">Oyentes</dt>
          <dd className="font-mono text-text tabular">{listenersTotal}</dd>
          <span className="text-text-muted">{P.listeners(listenersTotal)}</span>
        </div>
        <div className="flex items-baseline gap-3">
          <dt className="sr-only">Idiomas</dt>
          <dd className="font-mono text-text tabular">{targets}</dd>
          <span className="text-text-muted">{P.languages(targets)}</span>
        </div>
        <div className="flex items-baseline gap-3">
          <dt className="text-text-muted">p95</dt>
          <dd className="font-mono text-text tabular">{formatLag(p95)}</dd>
        </div>
      </dl>
      <div className="flex items-end gap-10">
        <div className="flex flex-col items-end gap-1" data-testid="projector-cost">
          <span className="text-[clamp(18px,2vh,22px)] text-text-muted">{P.costLabel}</span>
          <CostTicker usd={session?.costUsd ?? 0} className="text-[clamp(36px,4.4vh,48px)] leading-none text-text" />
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
