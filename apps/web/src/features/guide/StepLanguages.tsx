'use client';

import type { TargetLang } from '@radioguia/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { LangChip, StatusBanner } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { G, TARGETS } from './copy';

/**
 * Paso 2: el español es el origen (fijo); los destinos son chips seleccionables, mínimo 1 y máximo según el plan.
 * Pedir más de los permitidos muestra el aviso de cuota con "Ver planes".
 */
export function StepLanguages({
  value,
  onChange,
  max,
}: {
  value: TargetLang[];
  onChange: (v: TargetLang[]) => void;
  max: number;
}) {
  const [notice, setNotice] = useState<'min' | 'quota' | null>(null);
  const toggle = (l: TargetLang) => {
    if (value.includes(l)) {
      if (value.length === 1) return setNotice('min');
      setNotice(null);
      return onChange(value.filter((x) => x !== l));
    }
    if (value.length >= max) return setNotice('quota');
    setNotice(null);
    onChange(TARGETS.filter((x) => x === l || value.includes(x)));
  };
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h3 className="text-title">{G.source}</h3>
        <div>
          <LangChip lang="es" size="lg" hint="voz original" />
        </div>
        <p className="text-small text-text-muted">{G.sourceHint}</p>
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="text-title">{G.targets}</h3>
        <p className="text-small text-text-muted">{G.targetsHint(max)}</p>
        {/* biome-ignore lint/a11y/useSemanticElements: grupo de botones de alternancia */}
        <div role="group" aria-label={G.targets} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TARGETS.map((l) => (
            <LangChip
              key={l}
              lang={l}
              size="lg"
              selected={value.includes(l)}
              onClick={() => toggle(l)}
              className="w-full"
            />
          ))}
        </div>
        {notice === 'quota' ? (
          <StatusBanner
            tone="warn"
            title={G.quota(max)}
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/#precios">{G.seePlans}</Link>
              </Button>
            }
          />
        ) : notice === 'min' ? (
          <StatusBanner tone="info">{G.targetsMin}</StatusBanner>
        ) : null}
      </section>
    </div>
  );
}
