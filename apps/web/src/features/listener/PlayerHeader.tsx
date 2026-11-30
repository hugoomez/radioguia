'use client';

import type { ListenerStatus } from '@radioguia/realtime-client';
import { cn } from 'cn';
import { ChevronDown } from 'lucide-react';
import { motion } from 'motion/react';
import { endonym, formatLag, LiveDot, type LiveDotState, lagLevel, langColor } from '@/components/brand';
import { listenerSpring } from '@/components/motion/presets';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useListener } from './ListenerSession';

const DOT: Partial<Record<ListenerStatus, LiveDotState>> = {
  paused: 'paused',
  reconnecting: 'reconnecting',
  offline: 'reconnecting',
  connecting: 'paused',
  waiting_guide: 'paused',
};

const LAG_RING = { idle: 'text-line', ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' } as const;

/**
 * Cabecera del reproductor: estado, idioma actual (toca para cambiar) e indicador de retraso (solo color; la cifra
 * en un tooltip y en el nombre accesible).
 */
export function PlayerHeader({ onChangeLang }: { onChangeLang: () => void }) {
  const { state, t } = useListener();
  const dot = DOT[state.status] ?? 'live';
  const label =
    dot === 'live'
      ? t('join.live')
      : dot === 'reconnecting'
        ? t(state.status === 'offline' ? 'state.offline.title' : 'state.reconnecting.title')
        : state.status === 'paused'
          ? t('state.paused.title')
          : state.status === 'waiting_guide'
            ? t('join.soon')
            : t('state.connecting.title');
  // 0 = aún no ha sonado nada: sin datos.
  const lag = state.lagMs != null && state.lagMs > 0 ? state.lagMs : null;
  const level = state.lang === 'es' ? 'ok' : lagLevel(lag);
  const lagText =
    state.lang === 'es'
      ? t('player.original')
      : lag == null
        ? t('player.lagUnknown')
        : t('player.lag', { value: formatLag(lag) });
  return (
    <header className="flex h-14 items-center justify-between gap-3">
      <span data-testid="player-status" data-status={state.status} className="min-w-0 truncate">
        <LiveDot state={dot} label={label} />
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="lang-switch"
          onClick={onChangeLang}
          aria-label={`${t('player.changeLanguage')}: ${endonym(state.lang)}`}
          className="inline-flex h-12 items-center gap-2 rounded-full px-3 text-body hover:bg-surface-2"
        >
          <motion.span
            key={state.lang}
            aria-hidden
            className="size-2.5 rounded-full"
            style={{ background: langColor(state.lang) }}
            initial={{ scale: 2.2, opacity: 0.4 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={listenerSpring}
          />
          <span lang={state.lang} className="font-display text-[22px] italic">
            {endonym(state.lang)}
          </span>
          <ChevronDown aria-hidden className="size-4 text-text-muted" />
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={lagText}
              data-level={level}
              className="inline-flex size-12 items-center justify-center rounded-full hover:bg-surface-2"
            >
              <svg viewBox="0 0 20 20" className={cn('size-5', LAG_RING[level])} aria-hidden>
                <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.35" />
                <circle cx="10" cy="10" r="4" fill="currentColor" />
              </svg>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="font-mono tabular">
            {lagText}
          </TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
