'use client';

import type { PreflightCheck } from '@radioguia/realtime-client';
import { ArrowLeft, Radio } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { StatusBanner } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiClient, isMockApi } from '@/lib/api-client';
import { G, PF } from './copy';
import { useBroadcast } from './GuideBroadcast';
import { GuideShell } from './GuideShell';
import { PreflightRow } from './PreflightRow';
import { ShareQr } from './ShareQr';
import { useApi } from './useGuideData';

const REQUIRED: PreflightCheck['id'][] = ['mic_permission', 'mic_level', 'livekit', 'worker'];

/** Medidor del micro en vivo (12 tramos que se encienden con el nivel), para el "Di algo". */
function MicMeter({ level }: { level: number }) {
  const on = Math.round(Math.min(1, Math.max(0, level)) * 12);
  return (
    // biome-ignore lint/a11y/useSemanticElements: tramos propios, como LagMeter
    <div
      className="flex items-center gap-3 pl-14"
      role="meter"
      aria-label="Nivel del micrófono"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(level * 100)}
    >
      <div className="flex h-6 flex-1 items-end gap-1" aria-hidden>
        {Array.from({ length: 12 }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: tramos fijos
            key={i}
            className={`flex-1 rounded-[2px] transition-colors duration-(--dur-fast) ${i < on ? (i > 9 ? 'bg-warn' : 'bg-ok') : 'bg-line'}`}
            style={{ height: `${40 + i * 5}%` }}
          />
        ))}
      </div>
    </div>
  );
}

function browserHelp(): string {
  if (typeof navigator === 'undefined') return PF.permissionHelp.chrome;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|Safari/.test(ua) && !/Chrome|CriOS/.test(ua)) return PF.permissionHelp.safari;
  if (/Firefox/.test(ua)) return PF.permissionHelp.firefox;
  return PF.permissionHelp.chrome;
}

/**
 * Preparar emisión (/app/tours/[id]/emitir, BRIEFING §2.2 G4): crea la sesión, lanza la comprobación previa y
 * enseña el QR. "Empezar a emitir" se habilita con las cuatro primeras comprobaciones en verde.
 */
export function Preflight({ tourId }: { tourId: string }) {
  const router = useRouter();
  const { info, state, actions, activate } = useBroadcast();
  const [going, setGoing] = useState(false);
  const created = useRef(false);
  const { state: load, reload } = useApi(
    async (api) => {
      const [me, tour] = await Promise.all([api.me(), api.getTour(tourId)]);
      return { me, tour };
    },
    [tourId],
  );

  // 1) Crear la sesión (una vez) y activarla en el layout.
  const [createError, setCreateError] = useState(false);
  useEffect(() => {
    if (load.status !== 'ok' || created.current) return;
    if (info && info.tourId === tourId) return;
    created.current = true;
    const demo = load.data.me?.plan === 'demo';
    getApiClient()
      .createSession(tourId, { isDemo: demo, ...(demo && { customJoinCode: 'OVIEDO' }) })
      .then((s) =>
        activate({
          sessionId: s.sessionId,
          tourId,
          tourTitle: load.data.tour.title,
          joinCode: s.joinCode,
          joinUrl: s.joinUrl,
          projectorUrl: s.projectorUrl,
        }),
      )
      .catch(() => setCreateError(true));
  }, [load, info, tourId, activate]);

  // 2) En cuanto el hook está listo, la comprobación previa (si no se ha lanzado ya).
  // Se espera un momento a que el driver termine de iniciarse (el estado inicial también es `idle`).
  const statusRef = useRef(state?.status);
  statusRef.current = state?.status;
  useEffect(() => {
    if (state?.status !== 'idle' || !actions) return;
    const id = setTimeout(() => {
      if (statusRef.current === 'idle') void actions.runPreflight();
    }, 400);
    return () => clearTimeout(id);
  }, [state?.status, actions]);

  const checks = state?.checks ?? [];
  const byId = (id: PreflightCheck['id']) => checks.find((c) => c.id === id) ?? { id, state: 'pending' as const };
  const permissionDenied = state?.error?.code === 'MIC_PERMISSION' || byId('mic_permission').state === 'fail';
  const allOk = !permissionDenied && REQUIRED.every((id) => byId(id).state === 'ok');
  const retry = () => void actions?.runPreflight();

  const goLive = async () => {
    if (!info || !actions) return;
    setGoing(true);
    await actions.goLive();
    router.push(
      `/app/directo/${info.sessionId}${isMockApi() ? window.location.search.replace(/mock=[^&]*&?/, '') : ''}`,
    );
  };

  const me = load.status === 'ok' ? load.data.me : null;
  const title = load.status === 'ok' ? load.data.tour.title : '';
  return (
    <GuideShell me={me}>
      <div className="flex flex-col gap-8 pb-24 md:pb-0">
        <div className="flex flex-col gap-1">
          <Link
            href={`/app/tours/${tourId}`}
            className="-my-3 inline-flex items-center gap-1 py-3 text-small text-text-muted hover:text-text"
          >
            <ArrowLeft className="size-4" /> {title || G.backToDashboard}
          </Link>
          <h1 className="font-display text-display-m">{PF.title}</h1>
          <p className="text-body text-text-muted">{PF.subtitle}</p>
        </div>

        {load.status === 'error' || createError ? (
          <StatusBanner
            tone="error"
            title={PF.createError}
            action={
              <Button variant="outline" size="sm" onClick={reload}>
                {PF.retry}
              </Button>
            }
          />
        ) : null}

        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-label="Comprobaciones" className="flex flex-col">
            {!state ? (
              <div aria-hidden className="flex flex-col gap-4">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : (
              <ul className="flex flex-col" aria-live="polite">
                <PreflightRow
                  check={permissionDenied ? { id: 'mic_permission', state: 'fail' } : byId('mic_permission')}
                  detail={permissionDenied ? PF.permissionDenied : undefined}
                  help={permissionDenied ? browserHelp() : undefined}
                  action={
                    permissionDenied ? (
                      <Button size="sm" variant="outline" onClick={retry}>
                        {PF.retry}
                      </Button>
                    ) : undefined
                  }
                />
                <PreflightRow
                  check={byId('mic_level')}
                  detail={byId('mic_level').state === 'ok' ? PF.micHeard : PF.saySomething}
                  help={
                    byId('mic_level').state === 'fail' || byId('mic_level').state === 'warn' ? PF.noSignal : undefined
                  }
                >
                  {!permissionDenied && byId('mic_level').state !== 'ok' ? <MicMeter level={state.micLevel} /> : null}
                </PreflightRow>
                <PreflightRow
                  check={byId('livekit')}
                  help={byId('livekit').state === 'fail' ? PF.livekitDown : undefined}
                  action={
                    byId('livekit').state === 'fail' ? (
                      <Button size="sm" variant="outline" onClick={retry}>
                        {PF.retry}
                      </Button>
                    ) : undefined
                  }
                />
                <PreflightRow
                  check={byId('worker')}
                  help={byId('worker').state === 'fail' ? PF.workerDown : undefined}
                  action={
                    byId('worker').state === 'fail' ? (
                      <Button size="sm" variant="outline" onClick={retry}>
                        {PF.retry}
                      </Button>
                    ) : undefined
                  }
                />
                <PreflightRow
                  check={byId('wake_lock')}
                  help={
                    byId('wake_lock').state === 'warn' || byId('wake_lock').state === 'fail'
                      ? PF.wakeLockWarn
                      : undefined
                  }
                />
              </ul>
            )}
            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] md:static md:mt-6 md:border-0 md:bg-transparent md:p-0">
              <div className="mx-auto flex max-w-4xl flex-col items-stretch gap-2 md:items-start">
                <p className="hidden text-small text-text-muted md:block">{allOk ? '' : PF.goLiveHint}</p>
                <Button
                  size="lg"
                  onClick={goLive}
                  disabled={!allOk || going}
                  data-testid="go-live"
                  className="w-full md:w-auto"
                >
                  <Radio /> {going ? PF.goingLive : PF.goLive}
                </Button>
              </div>
            </div>
          </section>
          <div className="flex flex-col gap-4">
            {info ? (
              <ShareQr
                joinCode={info.joinCode}
                joinUrl={info.joinUrl}
                tourTitle={info.tourTitle}
                projectorUrl={info.projectorUrl}
              />
            ) : (
              <Skeleton className="h-[420px]" />
            )}
          </div>
        </div>
      </div>
    </GuideShell>
  );
}
