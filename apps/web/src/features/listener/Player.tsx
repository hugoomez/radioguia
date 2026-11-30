'use client';

import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useState } from 'react';
import { CaptionStack, langColor, PocketMode, SpeakingWave } from '@/components/brand';
import { crossFade } from '@/components/motion/presets';
import { RouteTheme } from '@/components/providers';
import { EndScreen } from './EndScreen';
import { LanguageSheet } from './LanguageSheet';
import { useListener } from './ListenerSession';
import { PlayerBanners } from './PlayerBanners';
import { MoreSheet, PlayerControls } from './PlayerControls';
import { PlayerHeader } from './PlayerHeader';
import { ReadingSheet } from './ReadingSheet';
import { ResumeOverlay } from './ResumeOverlay';
import { usePlayerPrefs } from './usePlayerPrefs';

/** Alto contraste: blanco sobre negro puro (o negro sobre blanco en modo sol), redefiniendo los tokens localmente. */
const HC_DARK = { '--bg': '#000000', '--surface': '#000000', '--text': '#ffffff', '--text-muted': '#c9d3dd' };
const HC_LIGHT = { '--bg': '#ffffff', '--surface': '#ffffff', '--text': '#000000', '--text-muted': '#2b3138' };

/**
 * Reproductor del oyente (/l/[code]/escuchar, BRIEFING §2.3 T2 y §9.5). Lo primero: la línea actual de
 * subtítulos, grande y palabra a palabra. Arriba, estado, idioma y retraso; abajo, controles para una mano.
 * Detalle: al cambiar de idioma los subtítulos hacen un fundido y el punto del idioma "salta" en la cabecera.
 */
export function Player() {
  const { state, t } = useListener();
  const { prefs, update, bigger, smaller } = usePlayerPrefs();
  const [langOpen, setLangOpen] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pocket, setPocket] = useState(false);

  if (state.status === 'ended') return <EndScreen />;

  const s = state.status;
  const dim = s === 'reconnecting' || s === 'offline';
  const waiting = s === 'connecting' || s === 'waiting_guide';
  const hc = prefs.highContrast ? (prefs.sun ? HC_LIGHT : HC_DARK) : undefined;
  const lastFinal = [...state.history].reverse().find((l) => l.kind === 'final');
  const emptyTitle =
    s === 'waiting_guide'
      ? t('state.waiting_guide.title')
      : waiting
        ? t('state.connecting.title')
        : t('player.waitingCaptions');

  return (
    <main
      className="mx-auto flex h-dvh w-full max-w-[560px] flex-col bg-bg px-5 pt-[max(8px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))] text-text"
      style={hc as CSSProperties | undefined}
    >
      {prefs.sun ? <RouteTheme theme="light" /> : null}
      {/* Modo bolsillo: el reproductor queda montado (no se reanima al despertar) pero fuera del render, así no
          pinta pulsos, palabras ni medidas de layout bajo la capa negra durante la hora de visita (C20). */}
      <div className={pocket ? 'hidden' : 'contents'} inert={pocket || undefined}>
        <PlayerHeader onChangeLang={() => setLangOpen(true)} />
        <PlayerBanners />

        <section className="relative min-h-0 flex-1 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={state.lang}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={crossFade}
              className="absolute inset-0 flex flex-col justify-end pb-6"
              data-testid="caption-history"
            >
              {state.current || state.history.length ? (
                <CaptionStack
                  current={state.current}
                  history={state.history}
                  size={prefs.size}
                  dim={dim}
                  currentTestId="caption-current"
                  accent={langColor(state.lang)}
                  className="h-full"
                />
              ) : (
                <div className="flex flex-col items-start gap-4 pb-4 text-text-muted">
                  <SpeakingWave active={waiting} lang={state.lang} label={emptyTitle} className="h-8" />
                  <p className="text-title text-text">{emptyTitle}</p>
                  {s === 'waiting_guide' ? <p className="text-body">{t('state.waiting_guide.body')}</p> : null}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          {/* Lectores de pantalla: solo los finales, y solo si el oyente lo pide (BRIEFING §9.7). */}
          <div aria-live={prefs.readAloud ? 'polite' : 'off'} className="sr-only" lang={state.lang}>
            {prefs.readAloud ? lastFinal?.text : null}
          </div>
        </section>

        <PlayerControls onReading={() => setReadingOpen(true)} onMore={() => setMoreOpen(true)} />
      </div>

      <LanguageSheet open={langOpen} onOpenChange={setLangOpen} />
      <ReadingSheet
        open={readingOpen}
        onOpenChange={setReadingOpen}
        prefs={prefs}
        onChange={update}
        onSmaller={smaller}
        onBigger={bigger}
      />
      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} onPocket={() => setPocket(true)} />
      <ResumeOverlay />
      {pocket ? (
        <PocketMode
          line={state.current}
          onWake={() => setPocket(false)}
          hint={t('player.pocketWake')}
          label={t('player.pocketLabel')}
        />
      ) : null}
    </main>
  );
}
