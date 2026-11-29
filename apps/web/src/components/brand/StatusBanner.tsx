import { cn } from 'cn';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

export type BannerTone = 'info' | 'warn' | 'error';

const ICON = { info: Info, warn: TriangleAlert, error: CircleAlert } as const;
const BORDER: Record<BannerTone, string> = { info: 'border-line', warn: 'border-warn', error: 'border-bad' };
const ICON_COLOR: Record<BannerTone, string> = { info: 'text-text-muted', warn: 'text-warn', error: 'text-bad' };

/**
 * Aviso de pantalla: icono + texto + acción opcional. El color del borde y del icono dice la gravedad; el texto
 * va siempre en --text (legible) y explica qué pasa y qué hacer. Error = role="alert"; el resto, role="status".
 */
export function StatusBanner({
  tone = 'info',
  title,
  children,
  action,
  className,
  testId,
}: {
  tone?: BannerTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  testId?: string;
}) {
  const Icon = ICON[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-tone={tone}
      data-testid={testId}
      className={cn(
        'flex items-start gap-3 rounded-md border-l-4 bg-surface-2 py-3 pr-3 pl-4 shadow-card',
        BORDER[tone],
        className,
      )}
    >
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', ICON_COLOR[tone])} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-text">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title ? 'text-small text-text-muted' : 'text-body')}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}
