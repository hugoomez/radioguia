'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { AgentAudioVisualizerAura } from '@/components/agents-ui/agent-audio-visualizer-aura';
import { AgentAudioVisualizerBar } from '@/components/agents-ui/agent-audio-visualizer-bar';
import { Button } from '@/components/ui/button';
import {
  CaptionSection,
  FeedbackSection,
  GuideControlsSection,
  IdentitySection,
  LangSection,
  ShareSection,
} from './design/brand-sections';
import { ColorSection, ControlsSection, MotionSection, TypeSection } from './design/foundation-sections';
import { BenchSection, Specimen } from './design/section';

/** Secciones del banco, en orden. */
const SECTIONS = [
  ['color', 'Color'],
  ['tipografia', 'Tipografía'],
  ['controles', 'Botones y campos'],
  ['movimiento', 'Movimiento'],
  ['identidad', 'Logo y LiveDot'],
  ['idiomas', 'Idiomas y oyentes'],
  ['subtitulos', 'Subtítulos'],
  ['guia', 'Micro, retraso y onda'],
  ['qr', 'QR'],
  ['avisos', 'Avisos y estados'],
  ['registros', 'Agents UI'],
] as const;

function RegistrySection() {
  return (
    <BenchSection
      id="registros"
      title="Agents UI"
      note="Visualizadores de voz instalados desde el registro; los componentes de marca los re-colorean con los tokens."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Specimen label="bar · speaking · --signal">
          <AgentAudioVisualizerBar state="speaking" barCount={5} size="md" color="#FF6B3D" />
        </Specimen>
        <Specimen label="bar · listening · --lang-en">
          <AgentAudioVisualizerBar state="listening" barCount={5} size="md" color="#6CB4FF" />
        </Specimen>
        <Specimen label="aura · speaking">
          <AgentAudioVisualizerAura state="speaking" size="lg" color="#FF6B3D" themeMode="dark" />
        </Specimen>
      </div>
    </BenchSection>
  );
}

export function DesignBench() {
  const { resolvedTheme, forcedTheme, setTheme } = useTheme();
  const current = forcedTheme ?? resolvedTheme;
  // El tema solo se conoce en el cliente: hasta montar, texto neutro (evita el error de hidratación).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-5 py-10 lg:grid-cols-[200px_1fr] lg:px-10">
      <nav aria-label="Secciones del sistema de diseño" className="lg:sticky lg:top-10 lg:self-start">
        <p className="mb-3 font-display text-title">Radioguía</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:flex-col">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="inline-flex h-10 items-center text-small text-text-muted hover:text-text lg:h-8"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex min-w-0 flex-col gap-16">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-display-l">Señal sobre piedra</h1>
            <p className="max-w-[60ch] text-body text-text-muted">
              Banco visual del sistema de diseño. Cada componente con todos sus estados; documentación en
              docs/design/DESIGN-SYSTEM.md.
            </p>
          </div>
          <Button
            variant="outline"
            disabled={!!forcedTheme}
            onClick={() => setTheme(current === 'dark' ? 'light' : 'dark')}
          >
            {mounted ? `Cambiar a ${current === 'dark' ? 'claro' : 'oscuro'}` : 'Cambiar tema'}
          </Button>
        </header>
        <ColorSection />
        <TypeSection />
        <ControlsSection />
        <MotionSection />
        <IdentitySection />
        <LangSection />
        <CaptionSection />
        <GuideControlsSection />
        <ShareSection />
        <FeedbackSection />
        <RegistrySection />
      </main>
    </div>
  );
}
