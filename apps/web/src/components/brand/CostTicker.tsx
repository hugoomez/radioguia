'use client';

import { cn } from 'cn';
import { NumberTicker } from '@/components/ui/number-ticker';

/**
 * Coste acumulado del tour en céntimos ("≈ 3,1 ¢"), subiendo con el number-ticker de Magic UI.
 * Una cifra decimal por debajo de 10 ¢; sin decimales por encima.
 */
export function CostTicker({
  usd,
  approx = true,
  className,
  testId,
}: {
  usd: number;
  approx?: boolean;
  className?: string;
  testId?: string;
}) {
  const cents = Math.max(0, usd * 100);
  const decimals = cents < 10 ? 1 : 0;
  return (
    <span data-testid={testId} className={cn('inline-flex items-baseline gap-[0.25em] font-mono tabular', className)}>
      <span className="sr-only">{`Coste aproximado: ${cents.toFixed(decimals).replace('.', ',')} céntimos`}</span>
      {approx ? <span aria-hidden>≈</span> : null}
      <NumberTicker aria-hidden value={Number(cents.toFixed(decimals))} decimalPlaces={decimals} />
      <span aria-hidden>¢</span>
    </span>
  );
}
