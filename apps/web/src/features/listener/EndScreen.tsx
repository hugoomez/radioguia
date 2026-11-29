'use client';

import { CathedralMark } from '@/components/brand';
import { useListener } from './ListenerSession';

/** Cierre del tour (provisional en C05; C06 añade valoración, propina y reseña). */
export function EndScreen() {
  const { state, t } = useListener();
  return (
    <main
      data-testid="end-screen"
      className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center gap-6 px-5 text-center"
    >
      <CathedralMark className="h-28 w-auto" />
      <h1 className="font-display text-display-m">{t('end.title')}</h1>
      <p className="text-body text-text-muted">{t('end.subtitle', { name: state.joinInfo?.tour.guideName ?? '' })}</p>
    </main>
  );
}
