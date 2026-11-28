'use client';

import { Mic, Radio } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { AgentAudioVisualizerAura } from '@/components/agents-ui/agent-audio-visualizer-aura';
import { AgentAudioVisualizerBar } from '@/components/agents-ui/agent-audio-visualizer-bar';
import { BlurFade } from '@/components/ui/blur-fade';
import { BorderBeam } from '@/components/ui/border-beam';
import { Button } from '@/components/ui/button';
import { Marquee } from '@/components/ui/marquee';
import { NumberTicker } from '@/components/ui/number-ticker';

const COLOR_TOKENS = [
  'bg',
  'surface',
  'surface-2',
  'line',
  'text',
  'text-muted',
  'signal',
  'stone',
  'ok',
  'warn',
  'bad',
] as const;
const LANG_TOKENS = [
  ['lang-es', 'Español'],
  ['lang-en', 'English'],
  ['lang-fr', 'Français'],
  ['lang-de', 'Deutsch'],
  ['lang-it', 'Italiano'],
  ['lang-pt', 'Português'],
] as const;
const TYPE_SCALE = [
  ['display-xl', 'font-display text-display-xl', 'Un guía, todos los idiomas'],
  ['display-l', 'font-display text-display-l', 'Visita a la Catedral de Oviedo'],
  ['display-m', 'font-display text-display-m', 'Cámara Santa'],
  ['title', 'font-sans text-title', 'Elige tu idioma'],
  ['body', 'font-sans text-body', 'La traducción se genera automáticamente con IA. No grabamos tu voz ni la del guía.'],
  ['small', 'font-sans text-small', 'Ponte los auriculares'],
  ['caption-mobile', 'font-sans text-caption-mobile', 'Cross of the Angels and the Victory Cross'],
  ['caption-projector', 'font-sans text-caption-projector', 'mit dem Engelskreuz und dem Siegeskreuz'],
] as const;

function Palette({ theme }: { theme: 'dark' | 'light' }) {
  return (
    <div data-theme={theme} className="rounded-lg border border-line bg-bg p-5 text-text">
      <h3 className="mb-4 font-display text-title">{theme === 'dark' ? 'Oscuro (por defecto)' : 'Claro · modo sol'}</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {COLOR_TOKENS.map((t) => (
          <div key={t} className="flex items-center gap-2">
            <span className="size-8 shrink-0 rounded-sm border border-line" style={{ background: `var(--${t})` }} />
            <code className="font-mono text-small">--{t}</code>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        {LANG_TOKENS.map(([t, name]) => (
          <span key={t} className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-small">
            <span className="size-2.5 rounded-full" style={{ background: `var(--${t})` }} />
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function DesignBench() {
  const { resolvedTheme, setTheme } = useTheme();
  // El tema solo se conoce en el cliente: hasta montar, texto neutro (evita el error de hidratación).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-12 px-5 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-small text-text-muted">/design · docs/design/DESIGN-SYSTEM.md</p>
          <h1 className="font-display text-display-l">Señal sobre piedra</h1>
        </div>
        <Button variant="outline" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          {mounted ? `Cambiar a ${resolvedTheme === 'dark' ? 'claro' : 'oscuro'}` : 'Cambiar tema'}
        </Button>
      </header>

      <section aria-labelledby="tokens" className="flex flex-col gap-4">
        <h2 id="tokens" className="font-display text-display-m">
          Color
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Palette theme="dark" />
          <Palette theme="light" />
        </div>
      </section>

      <section aria-labelledby="tipo" className="flex flex-col gap-4">
        <h2 id="tipo" className="font-display text-display-m">
          Tipografía
        </h2>
        <div className="flex flex-col gap-5">
          {TYPE_SCALE.map(([size, family, sample]) => (
            <div key={size} className="flex flex-col gap-1 border-b border-line pb-4">
              <code className="font-mono text-small text-text-muted">
                text-{size} · {family.split(' ')[0]}
              </code>
              <p className={family}>{sample}</p>
            </div>
          ))}
          <p className="font-mono text-display-m tabular text-text">
            1,8 s · 3,1 ¢ · <NumberTicker value={11} className="font-mono text-text" /> oyentes
          </p>
        </div>
      </section>

      <section aria-labelledby="botones" className="flex flex-col gap-4">
        <h2 id="botones" className="font-display text-display-m">
          Botones
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg">Empezar a escuchar</Button>
          <Button variant="secondary">Mostrar QR</Button>
          <Button variant="outline">Pausar</Button>
          <Button variant="ghost">Cancelar</Button>
          <Button variant="destructive">Terminar tour</Button>
          <Button disabled>Deshabilitado</Button>
          <Button size="icon" aria-label="Micrófono">
            <Mic />
          </Button>
        </div>
      </section>

      <section aria-labelledby="voz" className="flex flex-col gap-4">
        <h2 id="voz" className="font-display text-display-m">
          Visualizadores de voz (Agents UI)
        </h2>
        <div className="flex flex-wrap items-center gap-10">
          <AgentAudioVisualizerBar state="speaking" barCount={5} size="md" color="#FF6B3D" />
          <AgentAudioVisualizerBar state="listening" barCount={5} size="md" color="#6CB4FF" />
          <AgentAudioVisualizerAura state="speaking" size="lg" color="#FF6B3D" themeMode="dark" />
        </div>
      </section>

      <section aria-labelledby="magic" className="flex flex-col gap-4">
        <h2 id="magic" className="font-display text-display-m">
          Landing (Magic UI)
        </h2>
        <BlurFade delay={0.1}>
          <p className="font-display text-display-m text-stone">Un guía, todos los idiomas, cero aparatos.</p>
        </BlurFade>
        <Marquee pauseOnHover className="[--duration:30s]">
          {[
            'Welcome to the Cathedral',
            'Bienvenue à la cathédrale',
            'Willkommen in der Kathedrale',
            'Bienvenidos a la Catedral',
          ].map((t) => (
            <span key={t} className="mx-6 font-display text-title text-text-muted">
              {t}
            </span>
          ))}
        </Marquee>
        <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface">
          <span className="inline-flex items-center gap-2 text-title">
            <Radio className="text-signal" /> EN DIRECTO
          </span>
          <BorderBeam size={80} duration={8} colorFrom="#FF6B3D" colorTo="#D9C3A0" />
        </div>
      </section>
    </main>
  );
}
