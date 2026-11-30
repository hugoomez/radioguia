'use client';

import type { PreflightCheck } from '@radioguia/realtime-client';
import { cn } from 'cn';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { EASE } from '@/components/motion/presets';
import { PF } from './copy';

/** Icono de estado: punto que late (pendiente), check dibujado con pathLength (ok), aviso (warn), error (fail). */
function StateIcon({ state }: { state: PreflightCheck['state'] }) {
  const reduced = useReducedMotion();
  if (state === 'ok')
    return (
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-ok">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
          <motion.path
            d="M5 12.5l4.5 4.5L19 7.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={reduced ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.36, ease: EASE }}
          />
        </svg>
      </span>
    );
  if (state === 'warn')
    return (
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-warn">
        <TriangleAlert aria-hidden className="size-5" />
      </span>
    );
  if (state === 'fail')
    return (
      <span className="inline-flex size-10 items-center justify-center rounded-full bg-surface-2 text-bad">
        <CircleAlert aria-hidden className="size-5" />
      </span>
    );
  return (
    <span className="inline-flex size-10 items-center justify-center">
      <motion.span
        aria-hidden
        className="size-3 rounded-full bg-text-muted"
        animate={reduced ? { opacity: 0.6 } : { opacity: [0.3, 1, 0.3] }}
        transition={reduced ? { duration: 0 } : { duration: 1.2, repeat: Number.POSITIVE_INFINITY }}
      />
    </span>
  );
}

const STATE_TEXT: Record<PreflightCheck['state'], string> = {
  pending: PF.pending,
  ok: PF.ok,
  warn: 'Aviso',
  fail: 'Falla',
};

/** Una comprobación: icono, nombre, detalle (RTT, "Di algo"…) y, si falla, la ayuda y la acción. */
export function PreflightRow({
  check,
  detail,
  help,
  action,
  children,
}: {
  check: PreflightCheck;
  detail?: ReactNode;
  help?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li
      data-testid={`preflight-check-${check.id}`}
      data-state={check.state}
      className={cn(
        'flex flex-col gap-3 border-b border-line py-4 last:border-b-0',
        check.state === 'fail' && 'rounded-md border border-bad bg-surface-2 px-4',
      )}
    >
      {/* En el móvil la acción (Reintentar…) baja a su propia línea: el nombre y el detalle no se estrujan. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <StateIcon state={check.state} />
        <div className="flex min-w-0 flex-1 basis-40 flex-col">
          <span className="text-body font-semibold">{PF.checks[check.id]}</span>
          <span className={cn('text-small', check.state === 'pending' ? 'text-text-muted' : 'text-text-muted')}>
            {detail ?? check.detail ?? STATE_TEXT[check.state]}
          </span>
        </div>
        <span className="sr-only">{STATE_TEXT[check.state]}</span>
        {action ? <div className="shrink-0 max-sm:basis-full max-sm:pl-14">{action}</div> : null}
      </div>
      {children}
      {help ? <div className="pl-14 text-small text-text">{help}</div> : null}
    </li>
  );
}
