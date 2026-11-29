'use client';

import { AudioLines, Mic, Smartphone } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { AnimatedBeam } from '@/components/ui/animated-beam';

function Node({
  icon,
  label,
  refEl,
}: {
  icon: ReactNode;
  label: string;
  refEl: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        ref={refEl}
        className="relative z-10 inline-flex size-20 items-center justify-center rounded-full border border-line bg-surface text-text"
      >
        {icon}
      </div>
      <span className="text-small text-text-muted">{label}</span>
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
  return (
    <section id="como-funciona" aria-labelledby="como-funciona-h" className="scroll-mt-20 py-20 sm:py-28">
      <h2 id="como-funciona-h" className="font-display text-display-m text-balance sm:text-display-l">
        Cómo funciona
      </h2>
      <div ref={container} className="relative mt-12 flex items-start justify-between gap-6 px-2 sm:px-10">
        <Node refEl={guide} icon={<Mic className="size-8" strokeWidth={1.5} />} label="Guía" />
        <Node refEl={cloud} icon={<AudioLines className="size-8" strokeWidth={1.5} />} label="Traducción" />
        <Node refEl={phones} icon={<Smartphone className="size-8" strokeWidth={1.5} />} label="Turistas" />
        <AnimatedBeam
          containerRef={container}
          fromRef={guide}
          toRef={cloud}
          pathColor="#93A4B6"
          gradientStartColor="#D9C3A0"
          gradientStopColor="#6CB4FF"
          duration={3}
        />
        <AnimatedBeam
          containerRef={container}
          fromRef={cloud}
          toRef={phones}
          pathColor="#93A4B6"
          gradientStartColor="#6CB4FF"
          gradientStopColor="#C59BFF"
          duration={3}
          delay={1.5}
        />
      </div>
      <ol className="mt-14 grid gap-8 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3">
            <span className="font-mono text-small text-stone tabular">{i + 1}</span>
            <h3 className="text-title">{s.title}</h3>
            <p className="max-w-[36ch] text-body text-text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
