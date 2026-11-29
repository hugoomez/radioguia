'use client';

import { motion } from 'motion/react';
import { formatCents } from '@/components/brand';
import { EASE } from '@/components/motion/presets';
import { P } from './copy';

/**
 * Tecla C: capa de 6 s que oscurece todo y pone en el centro el coste real del tour, con la comparación en barras
 * frente a las radioguías físicas. La barra de Radioguía casi no se ve: esa es la gracia.
 */
export function CostSpotlight({ usd, langs, listeners }: { usd: number; langs: number; listeners: number }) {
  return (
    <motion.div
      role="dialog"
      aria-label="Coste del tour"
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-[5vh] bg-bg px-[10vw]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: EASE }}
    >
      <div className="flex flex-col items-center gap-4 text-center">
        <motion.p
          className="font-mono text-[clamp(110px,15vh,160px)] leading-none text-text tabular"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: EASE, delay: 0.1 }}
        >
          ≈ {formatCents(usd)}
        </motion.p>
        <p className="text-[clamp(26px,3vh,32px)] text-text-muted">{P.spotlightSub(langs, listeners)}</p>
      </div>
      <div className="flex w-full max-w-[1200px] flex-col gap-8">
        {[
          {
            label: P.spotlightHardware,
            value: P.spotlightHardwareValue,
            scale: 1,
            color: 'var(--text-muted)',
            mono: true,
          },
          { label: P.spotlightUs, value: P.spotlightUsValue, scale: 0.006, color: 'var(--stone)', mono: false },
        ].map((b, i) => (
          <div key={b.label} className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between text-[clamp(24px,2.8vh,30px)]">
              <span className="text-text">{b.label}</span>
              <span className={b.mono ? 'font-mono text-text tabular' : 'text-stone'}>{b.value}</span>
            </div>
            <div className="h-6 rounded-full bg-surface-2">
              <motion.div
                className="h-full origin-left rounded-full"
                style={{ background: b.color }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: b.scale }}
                transition={{ duration: 1.1, ease: EASE, delay: 0.5 + i * 0.5 }}
              />
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}
