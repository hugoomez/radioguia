'use client';

import type { Lang } from '@radioguia/contracts';
import type { LaneState } from '@radioguia/realtime-client';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { AgentAudioVisualizerAura } from '@/components/agents-ui/agent-audio-visualizer-aura';
import { endonym, langColor, QrPanel, SignalRings } from '@/components/brand';
import { NumberTicker } from '@/components/ui/number-ticker';
import { P } from './copy';

/** Campo de anillos de señal muy sutiles que laten desde el centro (0,04 de opacidad, 8 s por ciclo). */
export function RingField() {
  const reduced = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg
        aria-hidden
        className="absolute top-1/2 left-1/2 size-[200vmax] -translate-x-1/2 -translate-y-1/2"
        viewBox="0 0 100 100"
      >
        {[0, 1, 2, 3].map((i) => (
          <motion.circle
            key={i}
            cx="50"
            cy="50"
            r="50"
            fill="none"
            stroke="var(--text)"
            strokeWidth={0.12}
            style={{ transformOrigin: '50px 50px' }}
            initial={{ scale: 0.05 + i * 0.25, opacity: 0.04 }}
            animate={reduced ? { opacity: 0.04 } : { scale: [0.05, 1], opacity: [0.06, 0] }}
            transition={
              reduced
                ? { duration: 0 }
                : { duration: 8, repeat: Number.POSITIVE_INFINITY, ease: 'linear', delay: i * 2 }
            }
          />
        ))}
      </svg>
    </div>
  );
}

/** Ruido suave para el aura (sin audio real): un valor que deriva lentamente entre 0,15 y 0,45. */
function useSoftNoise(): number {
  const [v, setV] = useState(0.3);
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now() / 1000;
      setV(0.3 + 0.1 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 2.3));
    }, 120);
    return () => clearInterval(id);
  }, []);
  return v;
}

/** Contador por idioma: punto del color, endónimo y número que sube con NumberTicker. */
function LangCount({ lang, n }: { lang: Lang; n: number }) {
  return (
    <li className="flex items-baseline justify-between gap-8 border-b border-line py-3">
      <span className="flex items-center gap-4 font-display text-[40px] leading-none">
        <span aria-hidden className="size-4 rounded-full" style={{ background: langColor(lang) }} />
        <span lang={lang}>{endonym(lang)}</span>
      </span>
      <NumberTicker value={n} className="font-mono text-[40px] leading-none text-text tabular" />
    </li>
  );
}

/**
 * Estado `waiting` (mientras el jurado escanea): QR enorme a la izquierda con el aura coral detrás; a la derecha,
 * el título del tour, la invitación y los oyentes por idioma, que laten al entrar cada uno.
 */
export function WaitingView({
  tourTitle,
  joinCode,
  joinUrl,
  lanes,
  listenersTotal,
}: {
  tourTitle: string;
  joinCode: string;
  joinUrl: string;
  lanes: LaneState[];
  listenersTotal: number;
}) {
  const noise = useSoftNoise();
  return (
    <div className="relative grid flex-1 grid-cols-1 content-center items-center gap-[6vw] px-[5vw] lg:grid-cols-[auto_1fr] lg:content-normal">
      <div className="relative flex items-center justify-center">
        <div aria-hidden className="absolute top-[30vh] left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-70">
          <AgentAudioVisualizerAura state="speaking" size="xl" color="#FF6B3D" themeMode="dark" volume={noise} />
        </div>
        {joinUrl ? (
          <QrPanel
            variant="hero"
            joinCode={joinCode}
            joinUrl={joinUrl}
            layoutId="projector-qr"
            qrSize="min(60vh, 34vw)"
            testId="projector-qr"
            className="relative"
          />
        ) : null}
      </div>
      <div className="flex max-w-[56ch] flex-col gap-10">
        <div className="flex flex-col gap-5">
          <h1 className="font-display text-[clamp(48px,6.6vh,72px)] leading-[1.05] text-balance">{tourTitle}</h1>
          <p className="text-[clamp(26px,3vh,32px)] leading-tight text-stone">{P.scan}</p>
          <p className="text-[clamp(20px,2.2vh,24px)] text-text-muted">{P.noInstall}</p>
        </div>
        <div className="flex items-center gap-10">
          <SignalRings
            rings={lanes.filter((l) => l.lang !== 'es').map((l) => ({ lang: l.lang, listeners: l.listeners }))}
            size={200}
            className="shrink-0"
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="flex items-baseline gap-4 pb-3">
              <NumberTicker value={listenersTotal} className="font-mono text-[88px] leading-none text-text tabular" />
              <span className="text-[32px] text-text-muted">{P.listeners(listenersTotal)}</span>
            </p>
            <ul>
              {lanes.map((l) => (
                <LangCount key={l.lang} lang={l.lang} n={l.listeners} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
