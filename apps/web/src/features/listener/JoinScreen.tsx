'use client';

import type { ListenerStatus } from '@radioguia/realtime-client';
import { Headphones, Smartphone } from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { LiveDot, Logo } from '@/components/brand';
import { screenEnterVariants } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { BreathingRings, FullState, JoinSkeleton, NotFoundState, OfflineBanner, UnsupportedState } from './JoinStates';
import { LanguagePicker } from './LanguagePicker';
import { useListener } from './ListenerSession';
import { Swap } from './Swap';

/** Estados que ya pertenecen al reproductor: si se llega aquí con uno de ellos, se pasa a /escuchar. */
const PLAYER_STATES: readonly ListenerStatus[] = [
  'connecting',
  'waiting_guide',
  'live',
  'audio_blocked',
  'reconnecting',
  'degraded',
  'captions_only',
  'paused',
  'backgrounded',
  'ended',
];

/** Sin Wake Lock (iOS < 16.4, algunos navegadores): hay que pedir que no se apague la pantalla. */
function useNeedsScreenHint(): boolean {
  const [needs, setNeeds] = useState(false);
  useEffect(() => {
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && 'ontouchend' in document);
    setNeeds(ios || !('wakeLock' in navigator));
  }, []);
  return needs;
}

function Shell({ children, live }: { children: ReactNode; live?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-5 pt-[max(12px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      <header className="flex h-14 items-center justify-between">
        <Logo className="text-[26px]" />
        {live}
      </header>
      {children}
    </main>
  );
}

const Block = ({ i, children, className }: { i: number; children: ReactNode; className?: string }) => (
  <motion.div variants={screenEnterVariants} initial="hidden" animate="shown" custom={i} className={className}>
    {children}
  </motion.div>
);

/**
 * Página de entrada del oyente (/l/[code], BRIEFING §2.3 T1 y §9.5). Lo primero: el título del tour; la acción
 * principal: "Empezar a escuchar" (llama a actions.start() dentro del gesto y pasa al reproductor).
 * Detalle: al elegir idioma, todos los textos cambian a ese idioma con un fundido, antes de pulsar el botón.
 */
export function JoinScreen() {
  const { state, start: startSession, t, chooseLang, href } = useListener();
  const router = useRouter();
  const screenHint = useNeedsScreenHint();
  const [starting, setStarting] = useState(false);
  const { status, joinInfo, lang } = state;

  useEffect(() => {
    if (PLAYER_STATES.includes(status) && !starting) router.replace(href('/escuchar'));
  }, [status, starting, router, href]);

  const title = joinInfo?.tour.title;
  useEffect(() => {
    if (title) document.title = `${title} · Radioguía`;
  }, [title]);

  const start = () => {
    setStarting(true);
    // En el mismo gesto: desbloquea el audio (iOS) y pide el wake lock.
    startSession();
    router.push(href('/escuchar'));
  };

  if (status === 'loading')
    return (
      <Shell>
        <p className="sr-only" role="status">
          {t('join.loading')}
        </p>
        <div className="pt-8">
          <JoinSkeleton />
        </div>
      </Shell>
    );
  if (status === 'not_found')
    return (
      <Shell>
        <NotFoundState />
      </Shell>
    );
  if (status === 'full')
    return (
      <Shell>
        <FullState />
      </Shell>
    );
  if (status === 'unsupported')
    return (
      <Shell>
        <UnsupportedState />
      </Shell>
    );

  const scheduled = status === 'scheduled' || joinInfo?.state === 'scheduled';
  const offline = status === 'offline';
  const langs = joinInfo?.langs ?? ['en', 'fr', 'de', 'es'];
  return (
    <Shell
      live={
        offline ? null : scheduled ? (
          <LiveDot state="paused" label={t('join.soon')} />
        ) : (
          <LiveDot state="live" label={t('join.live')} />
        )
      }
    >
      {offline ? (
        <div className="pt-2">
          <OfflineBanner />
        </div>
      ) : null}
      <Block i={0} className="pt-8">
        <h1 data-testid="join-title" className="font-display text-[36px] leading-[40px] text-balance">
          {joinInfo?.tour.title}
        </h1>
        <p className="mt-3 text-body text-text-muted">
          <Swap k={lang}>{t('join.guide', { name: joinInfo?.tour.guideName ?? '' })}</Swap>
          <span aria-hidden className="px-2">
            ·
          </span>
          {joinInfo?.tour.city}
        </p>
      </Block>

      <Block i={1} className="pt-10">
        <h2 className="mb-4 text-title">
          <Swap k={lang}>{t('join.chooseLanguage')}</Swap>
        </h2>
        <LanguagePicker
          langs={langs}
          value={lang}
          onChange={chooseLang}
          label={t('join.chooseLanguage')}
          originalHint={t('join.originalHint')}
        />
      </Block>

      <Block i={2} className="flex flex-1 flex-col justify-end gap-5 pt-10">
        {scheduled ? (
          <div className="raised flex items-center gap-4 rounded-lg border border-line bg-surface p-4" role="status">
            <BreathingRings />
            <div className="flex flex-col gap-1">
              <p className="text-title">
                <Swap k={lang}>{t('state.scheduled.title')}</Swap>
              </p>
              <p className="text-small text-text-muted">
                <Swap k={lang}>{t('state.scheduled.body')}</Swap>
              </p>
            </div>
          </div>
        ) : (
          <>
            <p className="flex items-center gap-3 text-body">
              <Headphones aria-hidden className="size-6 shrink-0 text-stone" strokeWidth={1.75} />
              <Swap k={lang}>{t('join.headphones')}</Swap>
            </p>
            <Button
              size="lg"
              className="w-full"
              onClick={start}
              disabled={offline || starting || status !== 'ready'}
              data-testid="start-listening"
            >
              <Swap k={lang}>{starting ? t('join.starting') : t('join.start')}</Swap>
            </Button>
          </>
        )}
        <div className="flex flex-col gap-2 text-small text-text-muted">
          {screenHint && !scheduled ? (
            <p className="flex items-center gap-2">
              <Smartphone aria-hidden className="size-4 shrink-0" />
              <Swap k={lang}>{t('join.keepScreenOn')}</Swap>
            </p>
          ) : null}
          <p>
            <Swap k={lang}>{t('join.aiNotice')}</Swap>{' '}
            <Link href="/privacidad" className="underline underline-offset-4 hover:text-text">
              <Swap k={lang}>{t('join.privacy')}</Swap>
            </Link>
          </p>
        </div>
      </Block>
    </Shell>
  );
}

/** Mientras se decide el idioma (antes de montar la sesión): el mismo esqueleto que `loading`. */
export function JoinFallback() {
  return (
    <Shell>
      <div className="pt-8">
        <JoinSkeleton />
      </div>
    </Shell>
  );
}
