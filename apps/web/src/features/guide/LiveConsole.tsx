'use client';

import type { TargetLang } from '@radioguia/contracts';
import type { GuideStatus } from '@radioguia/realtime-client';
import { Flag, Headphones, Pause, Play, QrCode, Square } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  CaptionLine,
  endonym,
  formatElapsed,
  LiveDot,
  type LiveDotState,
  MicButton,
  type MicButtonState,
} from '@/components/brand';
import { DUR, EASE } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getApiClient, isMockApi } from '@/lib/api-client';
import { LC } from './copy';
import { useBroadcast } from './GuideBroadcast';
import { LangRow } from './LangRow';
import { ShareQr } from './ShareQr';

const DOT: Partial<Record<GuideStatus, LiveDotState>> = {
  live: 'live',
  mic_muted: 'live',
  worker_down: 'live',
  paused: 'paused',
  connecting: 'paused',
  reconnecting: 'reconnecting',
  ending: 'paused',
};

const LANG_ES: Record<TargetLang, string> = {
  en: 'el inglés',
  fr: 'el francés',
  de: 'el alemán',
  it: 'el italiano',
  pt: 'el portugués',
};

export type StatusTone = 'go' | 'wait' | 'bad' | 'quiet';
export interface ConsoleStatus {
  tone: StatusTone;
  title: string;
  sub: string;
}

/** "a, b y c" en castellano. */
const listEs = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

/**
 * La frase que responde a "¿puedo seguir hablando?" (una sola, por prioridad). Si el guía calla y alguna
 * traducción aún suena, le pide esperar a que se apague; si va con retraso, una pausa breve; si no, que siga.
 */
export function consoleStatus(o: {
  status: GuideStatus | undefined;
  alert: string | undefined;
  lagHigh: boolean;
  speaking: boolean;
  playing: TargetLang[];
}): ConsoleStatus {
  const { status } = o;
  if (status === 'worker_down')
    return { tone: 'bad', title: 'La traducción no está disponible.', sub: 'Los oyentes oyen tu voz original.' };
  if (status === 'reconnecting') return { tone: 'wait', title: 'Reconectando…', sub: 'Tu voz no se está enviando.' };
  if (status === 'ending' || status === 'ended')
    return { tone: 'quiet', title: 'Terminando.', sub: 'Los oyentes acaban de oír la traducción.' };
  if (status === 'paused') return { tone: 'quiet', title: 'En pausa.', sub: 'Los oyentes oyen tu voz original.' };
  if (status === 'mic_muted') return { tone: 'wait', title: 'Micro silenciado.', sub: 'Los oyentes no te oyen.' };
  if (status !== 'live') return { tone: 'quiet', title: 'Conectando…', sub: 'En un momento estás en directo.' };
  if (o.alert === 'lag_high' || o.lagHigh)
    return { tone: 'wait', title: 'Haz una pausa breve.', sub: 'La traducción va con retraso.' };
  if (!o.speaking && o.playing.length) {
    const who = listEs(o.playing.map((l) => LANG_ES[l]));
    return {
      tone: 'wait',
      title: `Espera un momento: ${who} aún ${o.playing.length > 1 ? 'suenan' : 'suena'}.`,
      sub: 'Cuando se apague su onda, sigue.',
    };
  }
  return { tone: 'go', title: 'Sigue hablando.', sub: 'Todos los idiomas van al día.' };
}

const TONE: Record<StatusTone, string> = {
  go: 'text-text',
  wait: 'text-warn',
  bad: 'text-bad',
  quiet: 'text-text-muted',
};

/**
 * Consola en directo (/app/directo/[id], BRIEFING §2.2 G5 y §9.5): una pantalla sin scroll en 390×844, para usar
 * con una mano. Lo primero: el botón del micro con los oyentes debajo; después, cada idioma con su retraso y la
 * onda que dice cuándo está sonando la traducción.
 */
export function LiveConsole({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const { info, state, actions, activate } = useBroadcast();
  const [qr, setQr] = useState(false);
  const [confirm, setConfirm] = useState(false);

  // Llegada directa (recarga o enlace): se activa la sesión con lo que se sepa de ella.
  useEffect(() => {
    if (info?.sessionId === sessionId) return;
    let alive = true;
    const base = { sessionId, tourId: '', tourTitle: '', joinCode: '', joinUrl: '', projectorUrl: '' };
    getApiClient()
      .sessionSummary(sessionId)
      .then((s) => alive && activate({ ...base, tourTitle: s.tourTitle, ...mockJoin() }))
      .catch(() => alive && activate({ ...base, ...mockJoin() }));
    return () => {
      alive = false;
    };
  }, [info?.sessionId, sessionId, activate]);

  // Si es la sesión recién creada en "Preparar emisión" y aún no está en directo, publicar el micro.
  useEffect(() => {
    if (state?.status === 'ready') void actions?.goLive();
  }, [state?.status, actions]);

  useEffect(() => {
    if (state?.status === 'ended') router.push(`/app/sesiones/${sessionId}`);
  }, [state?.status, router, sessionId]);

  const session = state?.session ?? null;
  const targets = (Object.keys(session?.langs ?? {}) as TargetLang[]).sort(
    (a, b) => ['en', 'fr', 'de', 'it', 'pt'].indexOf(a) - ['en', 'fr', 'de', 'it', 'pt'].indexOf(b),
  );
  const lagHigh = useLagHighFor3s(targets.some((l) => (session?.langs[l]?.lagMs ?? 0) > 4500));
  const status = consoleStatus({
    status: state?.status,
    alert: session?.alert,
    lagHigh,
    speaking: !!state?.speaking,
    playing: targets.filter((l) => session?.langs[l]?.speaking),
  });
  const listeners =
    (session?.sourceListeners ?? 0) + targets.reduce((s, l) => s + (session?.langs[l]?.listeners ?? 0), 0);
  const s = state?.status;
  const micState: MicButtonState =
    s === 'mic_muted' || state?.micMuted
      ? 'muted'
      : s === 'error'
        ? 'error'
        : s === 'live' || s === 'worker_down' || s === 'reconnecting'
          ? 'on'
          : 'disabled';
  const dot = DOT[s ?? 'connecting'] ?? 'paused';
  const dotLabel =
    dot === 'live' ? LC.live : dot === 'reconnecting' ? LC.reconnecting : s === 'paused' ? LC.paused : LC.connecting;
  const title = info?.tourTitle;
  const paused = s === 'paused';
  const ending = s === 'ending' || s === 'ended';

  return (
    <main className="mx-auto flex h-dvh w-full max-w-[560px] flex-col px-5 pt-[max(8px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))]">
      <header className="flex h-14 shrink-0 items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-display text-[20px] leading-6">{title || ' '}</span>
          <span className="flex items-center gap-3">
            <LiveDot state={dot} label={dotLabel} />
            <span className="font-mono text-small text-text-muted tabular">
              {formatElapsed(state?.elapsedSec ?? 0)}
            </span>
          </span>
        </div>
        <Button
          variant="secondary"
          size="icon"
          aria-label={LC.showQr}
          onClick={() => setQr(true)}
          disabled={!info?.joinUrl}
        >
          <QrCode />
        </Button>
      </header>

      <div
        className="min-h-[104px] shrink-0 pt-4"
        aria-live="polite"
        data-testid="guide-banner"
        data-tone={status.tone}
      >
        {/* Cambia en cada frase (cientos de veces por visita): sin salida ni espera, para que "Sigue hablando"
            llegue al instante. Solo un fundido corto cuando cambia el tono, no el texto (C20). */}
        <AnimatePresence initial={false}>
          <motion.div
            key={status.tone}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: DUR.fast, ease: EASE }}
          >
            <p className={`font-display text-[32px] leading-[36px] text-balance ${TONE[status.tone]}`}>
              {status.title}
            </p>
            <p className="mt-1 text-small text-text-muted">{status.sub}</p>
          </motion.div>
        </AnimatePresence>
      </div>

      <section className="flex min-h-[170px] flex-1 items-center justify-center gap-6 py-2">
        {state ? (
          <MicButton
            level={state.micLevel}
            state={micState}
            label={state.micMuted ? LC.unmute : LC.mute}
            onToggle={() => actions?.setMuted(!state.micMuted)}
            className="data-[state=disabled]:opacity-90"
          />
        ) : (
          <Skeleton className="size-[120px] rounded-full" />
        )}
        <p className="flex flex-col" data-testid="guide-mic">
          <span className="font-mono text-[44px] leading-none text-text tabular">{listeners}</span>
          <span className="font-display text-[20px] text-stone italic">{listeners === 1 ? 'oyente' : 'oyentes'}</span>
        </p>
      </section>

      <ul className="flex shrink-0 flex-col divide-y divide-line border-y border-line" aria-label="Idiomas">
        {targets.length
          ? targets.map((l) => <LangRow key={l} lang={l} status={session?.langs[l] ?? null} />)
          : [0, 1, 2].map((i) => (
              <li key={i} className="py-2.5">
                <Skeleton className="h-6" />
              </li>
            ))}
      </ul>

      <section aria-label={LC.understood} className="flex shrink-0 flex-col gap-1 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-small text-text-muted">{LC.understood}</h2>
          {session?.flagsTotal ? (
            <span className="inline-flex items-center gap-1.5 text-small text-warn">
              <Flag aria-hidden className="size-3.5" /> {LC.flags(session.flagsTotal)}
            </span>
          ) : null}
        </div>
        <div className="line-clamp-3 min-h-[3lh] text-body">
          {state?.sourceCaption ? (
            <CaptionLine line={state.sourceCaption} animate={false} />
          ) : (
            <p className="text-text-muted">{LC.understoodEmpty}</p>
          )}
        </div>
      </section>

      <div className="grid shrink-0 grid-cols-[1fr_1fr] gap-x-2 border-t border-line pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="justify-start px-2" disabled={ending || !targets.length}>
              <Headphones /> {state?.monitoringLang ? endonym(state.monitoringLang) : LC.monitor}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-48">
            {targets.map((l) => (
              <DropdownMenuItem key={l} className="h-12 text-body" onSelect={() => actions?.monitor(l)}>
                {endonym(l)}
              </DropdownMenuItem>
            ))}
            {state?.monitoringLang ? (
              <DropdownMenuItem className="h-12 text-body" onSelect={() => actions?.monitor(null)}>
                {LC.monitorOff}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          className="justify-start px-2"
          onClick={() => (paused ? actions?.resume() : actions?.pause())}
          disabled={ending || !state}
        >
          {paused ? <Play /> : <Pause />} {paused ? LC.resume : LC.pause}
        </Button>
        <Button
          variant="ghost"
          className="col-span-2 justify-start px-2 text-bad hover:bg-bad/10 hover:text-bad"
          onClick={() => setConfirm(true)}
          disabled={ending || !state}
          data-testid="guide-end"
        >
          <Square /> {LC.end}
        </Button>
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{LC.endTitle}</DialogTitle>
            <DialogDescription>{LC.endBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              {LC.cancel}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirm(false);
                void actions?.end();
              }}
            >
              {LC.endConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={qr} onOpenChange={setQr}>
        <SheetContent
          side="bottom"
          className="mx-auto max-w-[480px] rounded-t-lg px-5 pb-[max(24px,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="px-0">
            <SheetTitle className="text-title">{LC.showQr}</SheetTitle>
          </SheetHeader>
          {info?.joinUrl ? (
            <ShareQr joinCode={info.joinCode} joinUrl={info.joinUrl} tourTitle={info.tourTitle} compact />
          ) : null}
        </SheetContent>
      </Sheet>
    </main>
  );
}

/** true si `high` lleva más de 3 s seguidos (LAG.guideAlertAfterMs), como respaldo de `session.alert`. */
function useLagHighFor3s(high: boolean): boolean {
  const [on, setOn] = useState(false);
  const since = useRef<number | null>(null);
  useEffect(() => {
    if (!high) {
      since.current = null;
      setOn(false);
      return;
    }
    since.current ??= Date.now();
    const id = setTimeout(() => setOn(true), Math.max(0, 3000 - (Date.now() - since.current)));
    return () => clearTimeout(id);
  }, [high]);
  return on;
}

/** En modo simulado no hay forma de saber el código de una sesión abierta por enlace: el de la demo. */
function mockJoin() {
  if (!isMockApi()) return {};
  const joinUrl = `${window.location.origin}/l/OVIEDO`;
  return { joinCode: 'OVIEDO', joinUrl, projectorUrl: `${window.location.origin}/p/oviedo000001` };
}
