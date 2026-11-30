'use client';

import type { Lang } from '@radioguia/contracts';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { LangChip, Logo, SignalRings } from '@/components/brand';
import { screenEnterVariants } from '@/components/motion/presets';
import { AUTH } from './copy';

const PANEL_LANGS: Lang[] = ['en', 'fr', 'de'];

/**
 * Entrar / registro: dos columnas en escritorio (formulario + panel con el logo animado y la promesa del producto),
 * una en móvil (solo el formulario, con el logo arriba).
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <main className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
        {/* Mismo eje que el formulario: en tableta el logo no se queda suelto en la esquina. */}
        <div className="mx-auto w-full max-w-[420px] lg:hidden">
          <Logo animated className="text-[28px]" />
        </div>
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">{children}</div>
      </main>
      <aside className="relative hidden overflow-hidden bg-surface lg:flex lg:flex-col lg:justify-between lg:p-16">
        <Logo animated className="text-[40px]" />
        <motion.div
          variants={screenEnterVariants}
          initial="hidden"
          animate="shown"
          custom={2}
          className="relative z-10 flex max-w-[30ch] flex-col gap-6"
        >
          <p className="font-display text-display-l text-balance text-text">{AUTH.panelQuote}</p>
          <p className="text-title text-text-muted">{AUTH.panelBody}</p>
          <div className="flex flex-wrap gap-2">
            {PANEL_LANGS.map((l) => (
              <LangChip key={l} lang={l} size="sm" />
            ))}
          </div>
        </motion.div>
        <div aria-hidden className="absolute -right-56 -bottom-64 opacity-50">
          <SignalRings
            rings={PANEL_LANGS.map((lang, i) => ({ lang, listeners: 6 + i * 10 }))}
            size={520}
            base={30}
            k={18}
          />
        </div>
      </aside>
    </div>
  );
}
