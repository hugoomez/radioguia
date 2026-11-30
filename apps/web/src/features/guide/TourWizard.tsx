'use client';

import { ApiError, type Me, type TargetLang, type TourDetail } from '@radioguia/contracts';
import { ArrowLeft, ArrowRight, Radio } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { StatusBanner } from '@/components/brand';
import { EASE } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiClient } from '@/lib/api-client';
import { G, maxLangs, TARGETS } from './copy';
import { GlossaryTable, newRow, type Row, toInput } from './GlossaryTable';
import { GuideShell } from './GuideShell';
import { type Details, StepDetails, titleValid } from './StepDetails';
import { StepLanguages } from './StepLanguages';
import { Stepper } from './Stepper';
import { type SaveState, useAutosave } from './useAutosave';
import { useApi } from './useGuideData';

const STEP_PARAM = ['datos', 'idiomas', 'glosario'] as const;

function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <span aria-live="polite" className="text-small text-text-muted">
      {state === 'saving' ? G.saving : state === 'saved' ? G.saved : ''}
    </span>
  );
}

function StepFrame({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={step}
        initial={{ opacity: 0, x: 16 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -16 }}
        transition={{ duration: 0.22, ease: EASE }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/** /app/tours/nuevo: el paso 1 crea el borrador y pasa a editarlo (con guardado automático desde ahí). */
export function NewTour() {
  const router = useRouter();
  const { state } = useApi((api) => api.me());
  const [details, setDetails] = useState<Details>({ title: '', description: '', city: 'Oviedo' });
  const [showErrors, setShowErrors] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = state.status === 'ok' ? state.data : null;

  const create = async () => {
    setShowErrors(true);
    if (!titleValid(details.title) || !me) return;
    setCreating(true);
    try {
      const max = Math.max(1, maxLangs(me.plan));
      const tour = await getApiClient().createTour({
        title: details.title.trim(),
        description: details.description.trim(),
        city: details.city.trim() || 'Oviedo',
        targetLangs: (['en', 'fr', 'de'] as TargetLang[]).slice(0, max),
      });
      router.replace(`/app/tours/${tour.id}?paso=idiomas`);
    } catch (e) {
      setCreating(false);
      setError(e instanceof ApiError ? e.message : G.saveError);
    }
  };

  return (
    <GuideShell me={me}>
      <div className="flex flex-col gap-10">
        <h1 className="font-display text-display-m">{G.newTour}</h1>
        <Stepper steps={G.steps} current={0} maxReachable={0} />
        {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
        <StepDetails value={details} onChange={setDetails} showErrors={showErrors} />
        <div className="flex justify-end border-t border-line pt-6">
          <Button size="lg" onClick={create} disabled={creating || !me}>
            {G.next} <ArrowRight />
          </Button>
        </div>
      </div>
    </GuideShell>
  );
}

/** /app/tours/[tourId]: asistente de 3 pasos con guardado automático (toast "Guardado"). */
export function EditTour({ tourId }: { tourId: string }) {
  const { state, reload } = useApi(
    async (api) => {
      const [me, tour] = await Promise.all([api.me(), api.getTour(tourId)]);
      return { me, tour };
    },
    [tourId],
  );
  const me = state.status === 'ok' ? state.data.me : null;
  return (
    <GuideShell me={me} wide>
      {state.status === 'loading' ? (
        <div aria-hidden className="flex flex-col gap-8">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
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
        <Wizard tour={state.data.tour} me={state.data.me} />
      )}
    </GuideShell>
  );
}

function Wizard({ tour, me }: { tour: TourDetail; me: Me | null }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('paso');
    const i = STEP_PARAM.indexOf(p as (typeof STEP_PARAM)[number]);
    if (i > 0) setStep(i);
  }, []);
  const [details, setDetails] = useState<Details>({
    title: tour.title,
    description: tour.description,
    city: tour.city,
  });
  const [langs, setLangs] = useState<TargetLang[]>(tour.targetLangs);
  const [rows, setRows] = useState<Row[]>(() =>
    tour.glossary.map((g) => newRow(g.term, g.kind ?? 'other', { ...g.translations })),
  );
  const api = getApiClient();
  const s1 = useAutosave(details, (d) => api.updateTour(tour.id, { ...d, title: d.title.trim() }), {
    enabled: titleValid(details.title),
  });
  const s2 = useAutosave(langs, (l) => api.updateTour(tour.id, { targetLangs: l }));
  const s3 = useAutosave(rows, (r) => api.putGlossary(tour.id, toInput(r, langs)), { delay: 900 });
  const saveState = [s1, s2, s3].includes('saving') ? 'saving' : [s1, s2, s3].includes('saved') ? 'saved' : 'idle';
  const max = Math.max(1, maxLangs(me?.plan ?? 'guia'));
  const go = (i: number) => {
    setStep(i);
    window.history.replaceState(null, '', `?paso=${STEP_PARAM[i]}`);
  };

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Link
            href="/app"
            className="-my-3 inline-flex items-center gap-1 py-3 text-small text-text-muted hover:text-text"
          >
            <ArrowLeft className="size-4" /> {G.backToDashboard}
          </Link>
          <h1 className="font-display text-display-m text-balance">{details.title || tour.title}</h1>
        </div>
        <SaveIndicator state={saveState} />
      </div>
      <div className="max-w-xl">
        <Stepper steps={G.steps} current={step} onSelect={go} maxReachable={2} />
      </div>
      <StepFrame step={step}>
        {step === 0 ? (
          <div className="max-w-2xl">
            <StepDetails value={details} onChange={setDetails} showErrors />
          </div>
        ) : step === 1 ? (
          <div className="max-w-2xl">
            <StepLanguages value={langs} onChange={setLangs} max={max} />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex max-w-2xl flex-col gap-1">
              <h2 className="text-title">{G.glossaryTitle}</h2>
              <p className="text-small text-text-muted">{G.glossaryHint}</p>
            </div>
            <GlossaryTable rows={rows} onChange={setRows} langs={TARGETS.filter((l) => langs.includes(l))} />
          </div>
        )}
      </StepFrame>
      <div className="flex justify-between gap-3 border-t border-line pt-6">
        {step > 0 ? (
          <Button variant="ghost" size="lg" onClick={() => go(step - 1)}>
            <ArrowLeft /> {G.back}
          </Button>
        ) : (
          <span />
        )}
        {step < 2 ? (
          <Button
            size="lg"
            variant={step === 0 && !titleValid(details.title) ? 'secondary' : 'default'}
            onClick={() => go(step + 1)}
            disabled={step === 0 && !titleValid(details.title)}
          >
            {G.next} <ArrowRight />
          </Button>
        ) : (
          <Button asChild size="lg">
            <Link href={`/app/tours/${tour.id}/emitir`}>
              <Radio /> {G.done}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
