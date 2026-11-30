'use client';

import { AudioLines, Mic, Smartphone } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { type ReactNode, useRef } from 'react';
import { AnimatedBeam } from '@/components/ui/animated-beam';

function Node({
  icon,
  label,
  n,
  refEl,
}: {
  icon: ReactNode;
  label: string;
  n: number;
  refEl: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div
        ref={refEl}
        className="raised relative z-10 inline-flex size-16 items-center justify-center rounded-full border border-line bg-surface text-text sm:size-20"
      >
        {icon}
      </div>
      <span className="flex items-baseline gap-2 text-small text-text-muted">
        <span className="font-mono text-stone tabular">{n}</span>
        {label}
      </span>
    </div>
  );
}

const STEPS = [
  {
    title: 'Hablas',
    body: 'En español, con tu móvil y un micro de solapa. Abres la sesión y enseñas el QR.',
  },
  {
    title: 'La IA traduce',
    body: 'Una sola vez por idioma: transcribe, traduce con tu glosario y pone voz. Dos segundos detrás de ti.',
  },
  {
    title: 'Cada uno escucha en su idioma',
    body: 'Escanean el QR y oyen tu visita en su móvil, con sus auriculares, sin instalar nada. Con subtítulos.',
  },
];

/** Cómo funciona: guía → nube → móviles, unidos por la señal (animated-beam) y explicado en tres pasos. */
export function HowItWorks() {
  const container = useRef<HTMLDivElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const cloud = useRef<HTMLDivElement>(null);
  const phones = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  // La señal viaja guía → traducción → turistas, una vez cada 4,5 s y en orden (no dos haces a destiempo).
  const beam = {
    pathColor: 'var(--text-muted)',
    duration: 1.5,
    repeat: reduced ? 0 : Number.POSITIVE_INFINITY,
    repeatDelay: 3,
  };
  return (
    <section id="como-funciona" aria-labelledby="como-funciona-h" className="scroll-mt-20 py-20 sm:py-28">
      <h2 id="como-funciona-h" className="font-display text-display-m text-balance sm:text-display-l">
        Cómo funciona
      </h2>
      {/* Una retícula de 3 columnas para el diagrama y los pasos: cada nodo encabeza su paso, con el mismo borde. */}
      <div ref={container} className="relative mt-12 grid grid-cols-3 gap-6 sm:gap-8">
        <Node refEl={guide} n={1} icon={<Mic className="size-7 sm:size-8" strokeWidth={1.5} />} label="Guía" />
        <Node
          refEl={cloud}
          n={2}
          icon={<AudioLines className="size-7 sm:size-8" strokeWidth={1.5} />}
          label="Traducción"
        />
        <Node
          refEl={phones}
          n={3}
          icon={<Smartphone className="size-7 sm:size-8" strokeWidth={1.5} />}
          label="Turistas"
        />
        <AnimatedBeam
          containerRef={container}
          fromRef={guide}
          toRef={cloud}
          gradientStartColor="var(--stone)"
          gradientStopColor="var(--lang-en)"
          {...beam}
        />
        <AnimatedBeam
          containerRef={container}
          fromRef={cloud}
          toRef={phones}
          gradientStartColor="var(--lang-en)"
          gradientStopColor="var(--lang-fr)"
          delay={1.5}
          {...beam}
        />
      </div>
      <ol className="mt-10 grid gap-8 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3">
            <span className="font-mono text-small text-stone tabular sm:hidden">{i + 1}</span>
            <h3 className="text-title">{s.title}</h3>
            <p className="max-w-[36ch] text-body text-text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
