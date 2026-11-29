'use client';

import type { Lang } from '@radioguia/contracts';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { endonym, LagMeter, LiveDot, langColor } from '@/components/brand';

/** La misma frase del guía en cuatro idiomas (las del tour de la demo, con el glosario de Oviedo). */
const LINES: { lang: Lang; prev: string; text: string; live: string }[] = [
  {
    lang: 'en',
    prev: 'Inside the cathedral is the Holy Chamber, a World Heritage Site,',
    text: 'with the Cross of the Angels and the Victory Cross, the symbol of Asturias.',
    live: 'LIVE',
  },
  {
    lang: 'fr',
    prev: 'Dans la cathédrale se trouve la Chambre sainte, inscrite au patrimoine mondial,',
    text: 'avec la Croix des Anges et la Croix de la Victoire, le symbole des Asturies.',
    live: 'EN DIRECT',
  },
  {
    lang: 'de',
    prev: 'In der Kathedrale befindet sich die Heilige Kammer, ein Weltkulturerbe,',
    text: 'mit dem Engelskreuz und dem Siegeskreuz, dem Symbol Asturiens.',
    live: 'LIVE',
  },
  {
    lang: 'it',
    prev: 'Nella cattedrale si trova la Camera Santa, patrimonio dell’umanità,',
    text: 'con la Croce degli Angeli e la Croce della Vittoria, simbolo delle Asturie.',
    live: 'IN DIRETTA',
  },
];

/**
 * Móvil dibujado en CSS con el reproductor: la misma frase del guía alterna entre cuatro idiomas con un fundido
 * con desenfoque (como `blur-fade`). Decorativo para lectores de pantalla (el texto se repite en el hero).
 */
export function PhoneMock() {
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    // El primer cambio llega a los 5 s: la página carga quieta (y las auditorías no miden un texto a medio fundido).
    let id: ReturnType<typeof setInterval> | undefined;
    const first = setTimeout(() => {
      setI((v) => (v + 1) % LINES.length);
      id = setInterval(() => setI((v) => (v + 1) % LINES.length), 3200);
    }, 5000);
    return () => {
      clearTimeout(first);
      if (id) clearInterval(id);
    };
  }, []);
  const l = LINES[i] ?? LINES[0];
  if (!l) return null;
  return (
    <div aria-hidden className="relative mx-auto w-[300px] shrink-0 sm:w-[320px]">
      <div className="rounded-[48px] border border-line bg-surface p-3 shadow-card">
        <div className="relative flex h-[600px] flex-col overflow-hidden rounded-[38px] bg-bg px-5 pt-12 pb-6 sm:h-[640px]">
          <div className="absolute top-3 left-1/2 h-6 w-24 -translate-x-1/2 rounded-full bg-surface" />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={l.lang}
              className="flex flex-1 flex-col"
              initial={reduced ? { opacity: 0 } : { opacity: 0, filter: 'blur(6px)', y: 6 }}
              animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, filter: 'blur(6px)' }}
              transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
            >
              <div className="flex items-center justify-between">
                <LiveDot state="live" label={l.live} />
                <span className="inline-flex items-center gap-2 text-small">
                  <span className="size-2.5 rounded-full" style={{ background: langColor(l.lang) }} />
                  {endonym(l.lang)}
                </span>
              </div>
              <div className="mt-auto flex flex-col gap-4">
                <p lang={l.lang} className="text-[22px] leading-[30px] text-text-muted">
                  {l.prev}
                </p>
                <p lang={l.lang} className="text-[26px] leading-[34px] text-text">
                  {l.text}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
          <div className="mt-6 flex items-center justify-between border-t border-line pt-4">
            <LagMeter lagMs={1800} size="sm" />
            <span className="text-small text-text-muted">Radioguía</span>
          </div>
        </div>
      </div>
    </div>
  );
}
