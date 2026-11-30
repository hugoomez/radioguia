'use client';

import { Check, ExternalLink, HandCoins, Star } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useId, useState } from 'react';
import { CathedralMark, StatusBanner } from '@/components/brand';
import { screenEnterVariants } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { getApiClient } from '@/lib/api-client';
import { useListener } from './ListenerSession';

type SendState = 'idle' | 'sending' | 'sent' | 'error';

/** Estrellas 1–5 como grupo de radio: flechas para moverse, cada estrella con su nombre ("4 de 5 estrellas"). */
function Stars({
  value,
  onChange,
  label,
  groupLabel,
}: {
  value: number;
  onChange: (n: number) => void;
  label: (n: number) => string;
  groupLabel: string;
}) {
  const reduced = useReducedMotion();
  return (
    <div
      role="radiogroup"
      aria-label={groupLabel}
      className="flex items-center justify-center gap-1"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(5, value + 1));
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, value - 1));
      }}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= value;
        return (
          // biome-ignore lint/a11y/useSemanticElements: estrellas grandes dibujadas, no radios nativos
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            aria-label={label(n)}
            tabIndex={n === (value || 1) ? 0 : -1}
            data-testid={`rating-${n}`}
            onClick={() => onChange(n)}
            className="inline-flex size-14 items-center justify-center rounded-full"
          >
            <motion.span
              animate={on && !reduced ? { scale: [1, 1.18, 1] } : { scale: 1 }}
              transition={{ duration: 0.36, ease: 'easeOut', delay: on ? (n - 1) * 0.04 : 0 }}
              className="inline-flex"
            >
              <Star
                aria-hidden
                className="size-10 transition-colors duration-(--dur) ease-signal"
                strokeWidth={1.5}
                style={{ color: on ? 'var(--stone)' : 'var(--text-muted)', fill: on ? 'var(--stone)' : 'transparent' }}
              />
            </motion.span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Cierre del tour (BRIEFING §2.3 T3): "Gracias por venir" en el idioma del oyente, valoración 1–5 con comentario
 * opcional, y propina y reseña del guía si existen. Envío con apiClient.sendFeedback; error con reintento.
 */
export function EndScreen() {
  const { state, t } = useListener();
  const info = state.joinInfo;
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [send, setSend] = useState<SendState>('idle');
  const commentId = useId();

  const submit = async () => {
    if (!info || !rating) return;
    setSend('sending');
    try {
      await getApiClient().sendFeedback(info.sessionId, {
        lang: state.lang,
        rating,
        comment: comment.trim() || undefined,
      });
      setSend('sent');
    } catch {
      setSend('error');
    }
  };

  return (
    <main
      data-testid="end-screen"
      className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col gap-8 px-5 pt-[max(40px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]"
    >
      <motion.header
        variants={screenEnterVariants}
        initial="hidden"
        animate="shown"
        custom={0}
        className="flex flex-col items-center gap-4 text-center"
      >
        <CathedralMark className="h-24 w-auto" />
        <h1 className="font-display text-display-m">{t('end.title')}</h1>
        <p className="text-body text-text-muted">{t('end.subtitle', { name: info?.tour.guideName ?? '' })}</p>
      </motion.header>

      <motion.section
        variants={screenEnterVariants}
        initial="hidden"
        animate="shown"
        custom={1}
        className="raised flex flex-col gap-5 rounded-lg border border-line bg-surface p-5"
      >
        <AnimatePresence mode="wait" initial={false}>
          {send === 'sent' ? (
            <motion.div
              key="sent"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center gap-2 py-4 text-center"
              role="status"
            >
              <span className="inline-flex size-12 items-center justify-center rounded-full bg-surface-2 text-ok">
                <Check aria-hidden className="size-6" />
              </span>
              <p className="text-title">{t('end.sent')}</p>
              <p className="text-body text-text-muted">{t('end.sentBody')}</p>
            </motion.div>
          ) : (
            <motion.div key="form" exit={{ opacity: 0 }} className="flex flex-col gap-5">
              <h2 className="text-center text-title">{t('end.rate')}</h2>
              <Stars
                value={rating}
                onChange={setRating}
                label={(n) => t('end.star', { n })}
                groupLabel={t('end.rate')}
              />
              <AnimatePresence initial={false}>
                {rating ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col gap-2"
                  >
                    <label htmlFor={commentId} className="text-small text-text-muted">
                      {t('end.comment')}
                    </label>
                    <Textarea
                      id={commentId}
                      value={comment}
                      maxLength={500}
                      rows={3}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder={t('end.commentPlaceholder')}
                      className="min-h-24 text-body"
                    />
                  </motion.div>
                ) : null}
              </AnimatePresence>
              {send === 'error' ? <StatusBanner tone="error">{t('end.error')}</StatusBanner> : null}
              <Button
                size="lg"
                className="w-full"
                data-testid="feedback-submit"
                disabled={!rating || send === 'sending'}
                onClick={submit}
              >
                {send === 'sending' ? t('end.sending') : send === 'error' ? t('action.retry') : t('end.submit')}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      {info?.tipUrl || info?.reviewUrl ? (
        <motion.div
          variants={screenEnterVariants}
          initial="hidden"
          animate="shown"
          custom={2}
          className="flex flex-col gap-3"
        >
          {info?.tipUrl ? (
            <Button asChild variant="secondary" size="lg" className="w-full">
              <a href={info.tipUrl} target="_blank" rel="noopener noreferrer">
                <HandCoins /> {t('end.tip')}
                <ExternalLink aria-hidden className="size-4 opacity-60" />
              </a>
            </Button>
          ) : null}
          {info?.reviewUrl ? (
            <Button asChild variant="outline" size="lg" className="w-full">
              <a href={info.reviewUrl} target="_blank" rel="noopener noreferrer">
                {t('end.review')}
                <ExternalLink aria-hidden className="size-4 opacity-60" />
              </a>
            </Button>
          ) : null}
        </motion.div>
      ) : null}
    </main>
  );
}
