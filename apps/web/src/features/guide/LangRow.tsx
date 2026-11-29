'use client';

import type { LangStatus, TargetLang } from '@radioguia/contracts';
import { memo } from 'react';
import { endonym, LagMeter, langColor, SpeakingWave } from '@/components/brand';
import { LC } from './copy';

/**
 * Una fila por idioma en la consola: punto y endónimo, oyentes, medidor de retraso y la onda de "traducción
 * sonando" (se apaga suavemente cuando la cola se vacía: así el guía ve cuándo puede seguir), más el modo si no es
 * el normal.
 */
export const LangRow = memo(function LangRow({ lang, status }: { lang: TargetLang; status: LangStatus | null }) {
  const mode = status ? LC.modes[status.mode] : '';
  return (
    <li
      data-testid={`guide-lang-row-${lang}`}
      className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 py-2.5"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: langColor(lang) }} />
        <span lang={lang} className="truncate text-body font-semibold">
          {endonym(lang)}
        </span>
        <span className="font-mono text-small text-text-muted tabular">{status?.listeners ?? 0}</span>
        {mode ? <span className="truncate text-small text-warn">· {mode}</span> : null}
      </span>
      <SpeakingWave
        active={!!status?.speaking}
        lang={lang}
        label={`${endonym(lang)}: ${status?.speaking ? LC.translating : LC.silent}`}
        className="h-5"
      />
      <span data-testid={`guide-lag-${lang}`}>
        <LagMeter lagMs={status?.lagMs ?? null} size="sm" label={`Retraso ${endonym(lang)}`} />
      </span>
    </li>
  );
});
