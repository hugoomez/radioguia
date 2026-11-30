'use client';

import type { SessionSummary, TargetLang } from '@radioguia/contracts';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { endonym, formatCents, formatElapsed, formatLag, langColor } from '@/components/brand';
import { summaryCard } from '@/components/motion/presets';
import { NumberTicker } from '@/components/ui/number-ticker';
import { P } from './copy';

function Card({
  i,
  label,
  children,
  className,
}: {
  i: number;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={summaryCard(i)}
      className={`raised flex flex-col gap-4 rounded-lg bg-surface p-[clamp(20px,2.6vh,32px)] ${className ?? ''}`}
    >
      <h2 className="text-[clamp(20px,2.4vh,26px)] text-text-muted">{label}</h2>
      {children}
    </motion.section>
  );
}

/**
 * Estado `summary`: "Visita terminada" y tarjetas grandes que entran escalonadas (80 ms): duración, oyentes por
 * idioma, retraso p50/p95 por idioma, coste total y frases marcadas.
 */
export function SummaryView({ summary, sourceListeners }: { summary: SessionSummary; sourceListeners: number }) {
  const langs = Object.entries(summary.langs) as [TargetLang, NonNullable<SessionSummary['langs'][TargetLang]>][];
  const listeners = langs.reduce((s, [, l]) => s + l.listenersPeak, 0) + summary.sourceListenersPeak;
  const flags = langs.reduce((s, [, l]) => s + l.flags, 0);
  const big = 'font-mono text-[clamp(56px,7.4vh,80px)] leading-none text-text tabular';
  return (
    <div data-testid="projector-summary" className="flex flex-1 flex-col gap-[4vh] pt-[2vh]">
      <motion.h1
        className="font-display text-[clamp(52px,6.3vh,68px)] leading-[1.05]"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={summaryCard(0)}
      >
        {P.summaryTitle}
      </motion.h1>
      <div className="grid grid-cols-4 content-start gap-(--projector-gap)">
        <Card i={1} label="Duración">
          <p className={big}>{formatElapsed(summary.durationSec)}</p>
        </Card>
        <Card i={2} label="Oyentes">
          <p className={big}>
            <NumberTicker value={listeners} className="text-text" />
          </p>
        </Card>
        <Card i={3} label="Coste de traducción">
          <p className={`${big} whitespace-nowrap`}>≈ {formatCents(summary.costUsd)}</p>
        </Card>
        <Card i={4} label="Frases no entendidas">
          <p className={big}>
            <NumberTicker value={flags} className="text-text" />
          </p>
        </Card>
        <Card i={5} label="Por idioma: oyentes y retraso (p50 · p95)" className="col-span-4">
          <ul className="grid grid-cols-4 gap-[var(--projector-gap)]">
            <li className="flex flex-col gap-3 border-t-4 pt-4" style={{ borderColor: langColor('es') }}>
              <span className="text-[clamp(26px,3vh,32px)]" lang="es">
                {endonym('es')}
              </span>
              <span className="font-mono text-[clamp(40px,5vh,56px)] leading-none tabular">
                {sourceListeners || summary.sourceListenersPeak}
              </span>
              <span className="text-[clamp(20px,2.4vh,26px)] text-text-muted">{P.original}</span>
            </li>
            {langs.map(([lang, l]) => (
              <li key={lang} className="flex flex-col gap-3 border-t-4 pt-4" style={{ borderColor: langColor(lang) }}>
                <span className="text-[clamp(26px,3vh,32px)]" lang={lang}>
                  {endonym(lang)}
                </span>
                <span className="font-mono text-[clamp(40px,5vh,56px)] leading-none tabular">{l.listenersPeak}</span>
                <span className="font-mono text-[clamp(20px,2.4vh,26px)] text-text-muted tabular">
                  {formatLag(l.lagP50Ms)} · {formatLag(l.lagP95Ms)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
