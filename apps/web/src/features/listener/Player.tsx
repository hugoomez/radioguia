'use client';

import { CaptionStack, LiveDot } from '@/components/brand';
import { useListener } from './ListenerSession';

/** Reproductor provisional (C04): estado y subtítulos. C05 lo sustituye por el reproductor completo. */
export function Player() {
  const { state, t } = useListener();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-5 py-6">
      <header className="flex h-12 items-center">
        <LiveDot state="live" label={t('join.live')} />
        <span data-testid="player-status" className="sr-only">
          {state.status}
        </span>
      </header>
      <CaptionStack
        current={state.current}
        history={state.history}
        currentTestId="caption-current"
        className="flex-1"
      />
    </main>
  );
}
