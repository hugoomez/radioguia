'use client';

import { Volume2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { screenEnter } from '@/components/motion/presets';
import { useListener } from './ListenerSession';

/**
 * Capa a pantalla completa "Toca para activar el sonido" (audio bloqueado), "Toca para seguir escuchando" (volver
 * de segundo plano en iOS) o "Toca para escuchar" (se abrió el reproductor sin pasar por la entrada). Todo el
 * área es el botón: el toque es el gesto que desbloquea el audio.
 */
export function ResumeOverlay() {
  const { state, actions, t, start, startRequested } = useListener();
  const ref = useRef<HTMLButtonElement>(null);
  const s = state.status;
  const show = s === 'audio_blocked' || s === 'backgrounded' || (s === 'ready' && !startRequested);
  useEffect(() => {
    if (show) ref.current?.focus();
  }, [show]);
  if (!show) return null;
  const title =
    s === 'backgrounded'
      ? t('state.backgrounded.title')
      : s === 'ready'
        ? t('action.tapToListen')
        : t('state.audio_blocked.title');
  const body =
    s === 'backgrounded' ? t('state.backgrounded.body') : s === 'ready' ? null : t('state.audio_blocked.body');
  return (
    <motion.button
      ref={ref}
      type="button"
      data-testid="resume-overlay"
      onClick={() => (s === 'ready' ? start() : void actions.resumeLocal())}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={screenEnter()}
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-bg px-8 text-center"
    >
      <span className="relative inline-flex size-28 items-center justify-center rounded-full bg-signal text-on-signal">
        <Volume2 aria-hidden className="size-12" strokeWidth={1.75} />
      </span>
      <span className="flex max-w-[30ch] flex-col gap-2">
        <span className="font-display text-[36px] leading-[40px] text-balance text-text">{title}</span>
        {body ? <span className="text-body text-text-muted">{body}</span> : null}
      </span>
    </motion.button>
  );
}
