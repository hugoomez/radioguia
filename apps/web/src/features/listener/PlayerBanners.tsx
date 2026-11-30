'use client';

import { AnimatePresence, motion } from 'motion/react';
import { StatusBanner } from '@/components/brand';
import { screenEnter } from '@/components/motion/presets';
import { useListener } from './ListenerSession';

/**
 * Avisos sobre los subtítulos (§2.3): reconexión (ámbar, los subtítulos siguen), sin conexión (rojo), voz original,
 * solo subtítulos y pausa del guía. Uno a la vez; entran y salen con un fundido corto.
 */
export function PlayerBanners() {
  const { state, t } = useListener();
  const s = state.status;
  const banner =
    s === 'reconnecting'
      ? { tone: 'warn' as const, title: t('state.reconnecting.title'), body: t('state.reconnecting.body') }
      : s === 'offline'
        ? { tone: 'error' as const, title: t('state.offline.title'), body: t('state.offline.body') }
        : s === 'degraded'
          ? { tone: 'info' as const, title: t('state.degraded.title'), body: t('state.degraded.body') }
          : s === 'captions_only'
            ? { tone: 'info' as const, title: t('state.captions_only.title'), body: t('state.captions_only.body') }
            : s === 'paused'
              ? { tone: 'info' as const, title: t('state.paused.title'), body: t('state.paused.body') }
              : null;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {banner ? (
        <motion.div
          key={s}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={screenEnter()}
          className="pb-2"
        >
          <StatusBanner tone={banner.tone} title={banner.title} testId="player-banner">
            {banner.body}
          </StatusBanner>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
