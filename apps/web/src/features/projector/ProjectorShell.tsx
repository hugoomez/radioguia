'use client';

import { type ProjectorState, useProjectorFeed } from '@radioguia/realtime-client';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { formatElapsed, LiveDot, Logo } from '@/components/brand';
import { CostSpotlight } from './CostSpotlight';
import { P } from './copy';
import { DebugOverlay } from './DebugOverlay';
import { ProjectorLane } from './Lane';
import { StatsBar } from './StatsBar';
import { SummaryView } from './SummaryView';
import { useHotkeys } from './useHotkeys';
import { RingField, WaitingView } from './WaitingView';

type View = 'waiting' | 'live' | 'summary';

/**
 * Lo que se enseña al jurado. Nunca una pantalla de error: si la conexión falla, se mantiene la última vista buena
 * y solo cambia el LiveDot (ámbar); la explicación está en la capa D.
 */
export function viewFor(status: ProjectorState['status'], lastGood: View, qrOverride: boolean | null): View {
  const base: View =
    status === 'summary'
      ? 'summary'
      : status === 'live' || status === 'replay'
        ? 'live'
        : status === 'waiting'
          ? 'waiting'
          : lastGood;
  if (base === 'summary') return 'summary';
  if (qrOverride === true) return 'waiting';
  if (qrOverride === false) return 'live';
  return base;
}

/** Panel del proyector (/p/[sessionId]): `waiting` → `live` (el QR viaja a la esquina) → `summary`. */
export function ProjectorShell({ sessionId, projectorKey }: { sessionId: string; projectorKey: string }) {
  const { state, actions } = useProjectorFeed({ sessionId, projectorKey });
  const [qrOverride, setQrOverride] = useState<boolean | null>(null);
  const [spotlight, setSpotlight] = useState(false);
  const [debug, setDebug] = useState(false);
  const lastGood = useRef<View>('waiting');

  const view = viewFor(state.status, lastGood.current, qrOverride);
  useEffect(() => {
    if (
      state.status === 'waiting' ||
      state.status === 'live' ||
      state.status === 'replay' ||
      state.status === 'summary'
    )
      lastGood.current = view;
  });
  // Al pasar de verdad a directo (el guía habla), la tecla Q deja de forzar el QR grande.
  const prevStatus = useRef(state.status);
  useEffect(() => {
    if (prevStatus.current === 'waiting' && state.status === 'live') setQrOverride(null);
    prevStatus.current = state.status;
  }, [state.status]);

  useEffect(() => {
    if (!spotlight) return;
    const id = setTimeout(() => setSpotlight(false), 6000);
    return () => clearTimeout(id);
  }, [spotlight]);

  useHotkeys({
    f: () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.().catch(() => {});
    },
    q: () => setQrOverride(() => (view === 'waiting' ? false : true)),
    c: () => setSpotlight((s) => !s),
    d: () => setDebug((d) => !d),
    s: () => actions.showSummary(),
    r: () => (state.status === 'replay' ? actions.stopReplay() : actions.startReplay()),
    escape: () => {
      setSpotlight(false);
      setDebug(false);
    },
  });

  const offline = state.status === 'error' || state.status === 'connecting';
  const replay = state.status === 'replay';
  const elapsed = state.session?.elapsedSec ?? 0;
  const targets = state.lanes.filter((l) => l.lang !== 'es').length;

  return (
    <main
      data-testid="projector"
      data-view={view}
      className="relative flex h-dvh w-full flex-col overflow-hidden bg-bg px-[3vw] pt-[3vh] pb-[3vh] text-text"
    >
      {view === 'waiting' ? <RingField /> : null}
      <header className="relative z-10 flex items-center justify-between gap-8 pb-[2.5vh]">
        <div className="flex min-w-0 items-baseline gap-6">
          <Logo className="text-[clamp(30px,3.6vh,40px)]" />
          {view === 'live' && state.tourTitle ? (
            <span className="truncate font-display text-[clamp(30px,3.7vh,40px)] text-stone italic">
              {state.tourTitle}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-6">
          {replay ? (
            <span
              data-testid="replay-badge"
              className="rounded-full border-2 border-warn px-5 py-2 text-[clamp(20px,2.4vh,26px)] font-semibold text-warn"
            >
              {P.replay}
            </span>
          ) : null}
          {view === 'live' || offline ? (
            <>
              <LiveDot
                size="lg"
                state={offline ? 'reconnecting' : view === 'waiting' ? 'paused' : 'live'}
                label={offline ? P.reconnecting : view === 'waiting' ? null : P.live}
              />
              {view === 'live' ? (
                <span className="font-mono text-[clamp(26px,3.2vh,36px)] text-text tabular">
                  {formatElapsed(elapsed)}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      </header>

      <LayoutGroup>
        <AnimatePresence mode="popLayout" initial={false}>
          {view === 'waiting' ? (
            <motion.div
              key="waiting"
              className="relative z-10 flex flex-1 flex-col"
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
            >
              <WaitingView
                tourTitle={state.tourTitle}
                joinCode={state.joinCode}
                joinUrl={state.joinUrl}
                lanes={state.lanes}
                listenersTotal={state.listenersTotal}
              />
            </motion.div>
          ) : view === 'live' ? (
            <motion.div key="live" className="relative z-10 flex min-h-0 flex-1 flex-col" exit={{ opacity: 0 }}>
              {/* Pensado para 1280–1920; en una tableta vertical, 2 × 2 en vez de salirse por la derecha (C20). */}
              <div className="grid min-h-0 flex-1 grid-cols-2 lg:grid-cols-[0.82fr_1fr_1fr_1fr]">
                {state.lanes.map((lane, i) => (
                  <ProjectorLane key={lane.lang} lane={lane} index={i} tick={state.session?.atMs} />
                ))}
              </div>
              <StatsBar
                lanes={state.lanes}
                listenersTotal={state.listenersTotal}
                session={state.session}
                joinCode={state.joinCode}
                joinUrl={state.joinUrl}
                showQr
              />
            </motion.div>
          ) : state.summary ? (
            <motion.div
              key="summary"
              className="relative z-10 flex flex-1 flex-col"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <SummaryView
                summary={state.summary}
                sourceListeners={state.lanes.find((l) => l.lang === 'es')?.listeners ?? 0}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </LayoutGroup>

      <AnimatePresence>
        {spotlight ? (
          <CostSpotlight usd={state.session?.costUsd ?? 0} langs={targets} listeners={state.listenersTotal} />
        ) : null}
      </AnimatePresence>
      {debug ? <DebugOverlay state={state} /> : null}
      <div hidden data-e2e-probe>
        <span data-testid="projector-status">{state.status}</span>
      </div>
    </main>
  );
}
