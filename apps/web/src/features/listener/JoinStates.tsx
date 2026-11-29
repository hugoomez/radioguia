'use client';

import { JoinCodeSchema } from '@radioguia/contracts';
import { Copy, Users } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { CathedralMark, StatusBanner } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useListener } from './ListenerSession';

/** Bloque de estado del oyente: ilustración, título humano, una línea de ayuda y, si la hay, una acción. */
export function StateBlock({
  art,
  title,
  body,
  children,
  testId,
}: {
  art?: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <section data-testid={testId} className="flex flex-col items-center gap-5 py-6 text-center">
      {art}
      <div className="flex max-w-[34ch] flex-col gap-2">
        <h1 className="font-display text-[36px] leading-[40px]">{title}</h1>
        {body ? <p className="text-body text-text-muted">{body}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Esqueleto con la forma real de la tarjeta de entrada (título, guía, 4 idiomas, botón). */
export function JoinSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-8 pt-2">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-4/5" />
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="mt-1 h-5 w-2/5" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-40" />
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      </div>
      <Skeleton className="h-14 w-full" />
    </div>
  );
}

/** Anillos que "respiran" despacio (tour programado). Sin movimiento reducido: quietos. */
export function BreathingRings() {
  const reduced = useReducedMotion();
  return (
    <svg viewBox="0 0 120 120" className="size-28 text-stone" aria-hidden fill="none" stroke="currentColor">
      {[18, 34, 50].map((r, i) => (
        <motion.circle
          key={r}
          cx="60"
          cy="60"
          r={r}
          strokeWidth={1.5}
          style={{ transformOrigin: '60px 60px' }}
          initial={{ opacity: 0.25, scale: 0.96 }}
          animate={reduced ? { opacity: 0.6, scale: 1 } : { opacity: [0.25, 0.8, 0.25], scale: [0.96, 1, 0.96] }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 3.2, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut', delay: i * 0.5 }
          }
        />
      ))}
      <circle cx="60" cy="60" r="4" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** No encontramos el tour: ilustración + campo para escribir el código con validación en vivo. */
export function NotFoundState() {
  const { t } = useListener();
  const router = useRouter();
  const id = useId();
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);
  const normalized = code.trim().toUpperCase();
  const valid = JoinCodeSchema.safeParse(normalized).success;
  const showError = touched && normalized.length > 0 && !valid;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid) return;
    // Se conservan ?theme, ?lang… pero no el escenario simulado que llevó a esta pantalla.
    const q = new URLSearchParams(window.location.search);
    q.delete('mock');
    const s = q.toString();
    router.push(`/l/${normalized}${s ? `?${s}` : ''}`);
  };
  return (
    <StateBlock
      testId="join-not-found"
      art={<CathedralMark className="h-28 w-auto" />}
      title={t('state.not_found.title')}
      body={t('state.not_found.body')}
    >
      <form onSubmit={submit} noValidate className="flex w-full max-w-[320px] flex-col gap-3 text-left">
        <label htmlFor={id} className="text-small text-text-muted">
          {t('code.label')}
        </label>
        <Input
          id={id}
          value={code}
          onChange={(e) =>
            setCode(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/gi, '')
                .slice(0, 6),
            )
          }
          onBlur={() => setTouched(true)}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={showError || undefined}
          aria-describedby={`${id}-hint`}
          placeholder="OVIEDO"
          className="h-14 text-center font-mono text-[28px] tracking-[0.3em] uppercase"
        />
        <p id={`${id}-hint`} className={showError ? 'text-small text-bad' : 'text-small text-text-muted'}>
          {showError ? t('code.invalid') : t('code.hint')}
        </p>
        <Button type="submit" size="lg" disabled={!valid} className="w-full">
          {t('code.submit')}
        </Button>
      </form>
    </StateBlock>
  );
}

export function FullState() {
  const { t } = useListener();
  return (
    <StateBlock
      testId="join-full"
      art={<Users aria-hidden className="size-12 text-stone" strokeWidth={1.5} />}
      title={t('state.full.title')}
      body={t('state.full.body')}
    />
  );
}

export function UnsupportedState() {
  const { t } = useListener();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href.split('?')[0] ?? window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <StateBlock
      testId="join-unsupported"
      art={<CathedralMark className="h-24 w-auto" />}
      title={t('state.unsupported.title')}
      body={t('state.unsupported.body')}
    >
      <Button size="lg" variant="secondary" onClick={copy} className="w-full max-w-[320px]">
        <Copy /> {copied ? t('action.linkCopied') : t('action.copyLink')}
      </Button>
    </StateBlock>
  );
}

export function OfflineBanner() {
  const { t } = useListener();
  return (
    <StatusBanner tone="error" title={t('state.offline.title')} testId="offline-banner">
      {t('state.offline.body')}
    </StatusBanner>
  );
}
