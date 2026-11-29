import { cn } from 'cn';
import { formatLag, type LagLevel, lagLevel } from './format';

const SEGMENTS = 10;
/** Cada tramo son 600 ms: 10 tramos = 6 s (por encima de LAG.dropAboveMs ya no importa la precisión). */
const MS_PER_SEGMENT = 600;

const FILL: Record<LagLevel, string> = { idle: 'bg-line', ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' };
const TEXT: Record<LagLevel, string> = { idle: 'text-text-muted', ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' };

/** Tramos encendidos para un retraso (mínimo 1 si hay retraso). */
export function lagSegments(ms: number | null | undefined): number {
  if (ms == null || !Number.isFinite(ms)) return 0;
  return Math.max(1, Math.min(SEGMENTS, Math.ceil(ms / MS_PER_SEGMENT)));
}

/**
 * Medidor de retraso: 10 tramos + cifra en mono ("1,8 s"). Color por umbral de LAG; nunca solo color: cifra y
 * número de tramos dicen lo mismo. `role="meter"`.
 */
export function LagMeter({
  lagMs,
  size = 'md',
  showValue = true,
  label = 'Retraso de la traducción',
  className,
}: {
  lagMs: number | null;
  size?: 'sm' | 'md' | 'lg';
  showValue?: boolean;
  label?: string;
  className?: string;
}) {
  // 0 (o menos) = aún no ha sonado ningún segmento: sin datos, no "0,0 s" en verde.
  const ms = lagMs != null && lagMs > 0 ? lagMs : null;
  const level = lagLevel(ms);
  const on = lagSegments(ms);
  const text = formatLag(ms);
  const seg = { sm: 'h-2.5 w-1', md: 'h-3.5 w-1.5', lg: 'h-5 w-2' }[size];
  return (
    // biome-ignore lint/a11y/useSemanticElements: tramos dibujados a mano; <meter> nativo no admite este diseño
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={6}
      aria-valuenow={ms == null ? undefined : Math.round(ms / 100) / 10}
      aria-valuetext={ms == null ? 'sin datos' : text}
      data-level={level}
      className={cn('inline-flex items-center gap-2.5', className)}
    >
      <span className="inline-flex items-end gap-[3px]" aria-hidden>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: tramos fijos
            key={i}
            className={cn(
              'rounded-[2px] transition-colors duration-(--dur) ease-signal',
              seg,
              i < on ? FILL[level] : 'bg-line',
            )}
          />
        ))}
      </span>
      {showValue ? (
        <span
          className={cn(
            'font-mono whitespace-nowrap tabular transition-colors duration-(--dur)',
            size === 'lg' ? 'text-title' : size === 'sm' ? 'text-[13px]' : 'text-small',
            TEXT[level],
          )}
        >
          {text}
        </span>
      ) : null}
    </div>
  );
}
