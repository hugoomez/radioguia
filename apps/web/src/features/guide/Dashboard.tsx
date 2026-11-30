'use client';

import type { Me, Tour } from '@radioguia/contracts';
import { BookOpenText, Pencil, Plus, Radio } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState, LangChip, StatusBanner } from '@/components/brand';
import { screenEnterVariants } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiClient, isMockApi } from '@/lib/api-client';
import { G } from './copy';
import { GuideShell } from './GuideShell';
import { useApi } from './useGuideData';

/** Consumo del mes: barra de 4 px (escala, no ancho animado) y la cifra en texto. */
export function UsageMeter({ me }: { me: Me }) {
  const { translationMinutes: used, quotaMinutes: quota } = me.usage;
  const ratio = quota > 0 ? Math.min(1, used / quota) : 0;
  const tone = ratio > 0.9 ? 'bg-bad' : ratio > 0.75 ? 'bg-warn' : 'bg-text';
  return (
    <div className="flex flex-col gap-2" data-testid="usage-meter">
      <div className="flex items-baseline justify-between gap-4 text-small">
        <span className="text-text">{G.usage(used, quota)}</span>
        <span className="text-text-muted">Plan {G.plan(me.plan)}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Consumo de traducción del mes"
        aria-valuemin={0}
        aria-valuemax={quota}
        aria-valuenow={used}
        className="h-1 overflow-hidden rounded-full bg-line"
      >
        <div className={`h-full origin-left ${tone}`} style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </div>
  );
}

/** `primary`: el botón de emitir es la acción principal (coral) solo si hay un único tour. */
export function TourCard({ tour, i, primary }: { tour: Tour; i: number; primary: boolean }) {
  return (
    <motion.li
      variants={screenEnterVariants}
      initial="hidden"
      animate="shown"
      custom={i}
      data-testid="tour-card"
      className="raised flex flex-col gap-5 rounded-lg border border-line bg-surface p-5"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-[28px] leading-[32px] text-balance">{tour.title}</h2>
          {tour.status === 'draft' ? (
            <span className="shrink-0 rounded-full border border-line px-3 py-1 text-small text-text-muted">
              {G.draft}
            </span>
          ) : null}
        </div>
        <p className="text-small text-text-muted">
          {tour.city} · {G.lastSession(tour.lastSessionAt)}
        </p>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Idiomas">
        {tour.targetLangs.map((l) => (
          <li key={l}>
            <LangChip lang={l} size="sm" />
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-2 text-small text-text-muted">
        <BookOpenText aria-hidden className="size-4" /> {G.terms(tour.glossaryCount)}
      </p>
      <div className="mt-auto flex gap-2">
        <Button asChild variant="secondary" className="flex-1">
          <Link href={`/app/tours/${tour.id}`}>
            <Pencil /> {G.edit}
          </Link>
        </Button>
        <Button asChild variant={primary ? 'default' : 'secondary'} className="flex-1">
          <Link href={`/app/tours/${tour.id}/emitir`}>
            <Radio /> {G.broadcast}
          </Link>
        </Button>
      </div>
    </motion.li>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-8">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-6 w-full" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

/** Panel del guía (/app): tours en tarjetas, consumo del mes y, si no hay tours, el estado vacío con el ejemplo. */
export function Dashboard() {
  const router = useRouter();
  const { state, reload } = useApi(async (api) => {
    const [me, tours] = await Promise.all([api.me(), api.listTours()]);
    // Revisión visual del estado vacío en modo simulado: /app?mock=empty
    const empty = isMockApi() && new URLSearchParams(window.location.search).get('mock') === 'empty';
    return { me, tours: empty ? [] : tours };
  });
  const [cloning, setCloning] = useState(false);

  const cloneDemo = async () => {
    setCloning(true);
    try {
      const tour = await getApiClient().cloneDemoTour();
      router.push(`/app/tours/${tour.id}`);
    } catch {
      setCloning(false);
      toast.error(G.loadError);
    }
  };

  const me = state.status === 'ok' ? state.data.me : null;
  return (
    <GuideShell me={me}>
      {state.status === 'loading' ? (
        <DashboardSkeleton />
      ) : state.status === 'error' ? (
        <StatusBanner
          tone="error"
          title={G.loadError}
          action={
            <Button variant="outline" size="sm" onClick={reload}>
              {G.retry}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="font-display text-display-m">{G.dashboardTitle}</h1>
            {state.data.tours.length ? (
              <Button asChild variant="outline" data-testid="tour-new">
                <Link href="/app/tours/nuevo">
                  <Plus /> {G.newTour}
                </Link>
              </Button>
            ) : null}
          </div>
          {me ? <UsageMeter me={me} /> : null}
          {state.data.tours.length ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              {state.data.tours.map((t, i) => (
                <TourCard key={t.id} tour={t} i={i} primary={state.data.tours.length === 1} />
              ))}
            </ul>
          ) : (
            <EmptyState
              title={G.emptyTitle}
              description={G.emptyBody}
              action={
                <>
                  <Button asChild size="lg" data-testid="tour-new" className="w-full sm:w-auto">
                    <Link href="/app/tours/nuevo">
                      <Plus /> {G.newTour}
                    </Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={cloneDemo}
                    disabled={cloning}
                    data-testid="tour-demo"
                    className="h-auto min-h-14 w-full whitespace-normal py-3 sm:w-auto"
                  >
                    {cloning ? G.cloning : G.useDemo}
                  </Button>
                </>
              }
            />
          )}
        </div>
      )}
    </GuideShell>
  );
}
