'use client';

import { Mic, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { crossFadeVariants, listenerSpring, screenEnterVariants, wordEnterVariants } from '@/components/motion/presets';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NumberTicker } from '@/components/ui/number-ticker';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { contrastRatio } from '@/styles/contrast';
import { BenchSection, Specimen } from './section';

const COLOR_TOKENS = ['bg', 'surface', 'surface-2', 'line', 'text', 'text-muted', 'signal', 'on-signal', 'stone'];
const STATE_TOKENS = ['ok', 'warn', 'bad'];
const LANGS = [
  ['es', 'Español'],
  ['en', 'English'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['it', 'Italiano'],
  ['pt', 'Português'],
] as const;
const CONTRAST_PAIRS: [string, string][] = [
  ['text', 'bg'],
  ['text-muted', 'bg'],
  ['text-muted', 'surface'],
  ['text-muted', 'surface-2'],
  ['signal', 'bg'],
  ['on-signal', 'signal'],
  ['ok', 'surface'],
  ['warn', 'surface'],
  ['bad', 'surface'],
  ['stone', 'bg'],
];

/** Lee los valores reales de los tokens de un tema (lo que pinta el navegador, no una copia). */
function useTokenValues(ref: React.RefObject<HTMLElement | null>, names: string[]) {
  const [values, setValues] = useState<Record<string, string>>({});
  // biome-ignore lint/correctness/useExhaustiveDependencies: lista fija
  useEffect(() => {
    if (!ref.current) return;
    const cs = getComputedStyle(ref.current);
    setValues(Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(`--${n}`).trim()])));
  }, [ref]);
  return values;
}

function Palette({ theme }: { theme: 'dark' | 'light' }) {
  const ref = useRef<HTMLDivElement>(null);
  const all = [...COLOR_TOKENS, ...STATE_TOKENS];
  const v = useTokenValues(ref, all);
  return (
    <div ref={ref} data-theme={theme} className="flex flex-col gap-5 rounded-lg border border-line bg-bg p-5 text-text">
      <h3 className="text-title">{theme === 'dark' ? 'Oscuro · guía y proyector' : 'Claro · modo sol'}</h3>
      <ul className="grid grid-cols-2 gap-3">
        {all.map((t) => (
          <li key={t} className="flex items-center gap-3">
            <span className="size-10 shrink-0 rounded-sm border border-line" style={{ background: `var(--${t})` }} />
            <span className="flex flex-col">
              <code className="font-mono text-small">--{t}</code>
              <code className="font-mono text-[12px] text-text-muted uppercase">{v[t]}</code>
            </span>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap gap-2" aria-label="Colores de idioma">
        {LANGS.map(([code, name]) => (
          <li
            key={code}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-line px-4 text-small"
          >
            <span className="size-2.5 rounded-full" style={{ background: `var(--lang-${code})` }} />
            {name}
          </li>
        ))}
      </ul>
      <table className="w-full text-small">
        <caption className="pb-2 text-left text-text-muted">Contraste medido (WCAG 2.2, AA = 4,5:1)</caption>
        <tbody>
          {CONTRAST_PAIRS.map(([fg, bg]) => {
            const r = v[fg] && v[bg] ? contrastRatio(v[fg], v[bg]) : null;
            return (
              <tr key={`${fg}-${bg}`} className="border-t border-line">
                <td className="py-1.5">
                  <span
                    className="rounded-sm px-2 py-0.5"
                    style={{ color: `var(--${fg})`, background: `var(--${bg})` }}
                  >
                    --{fg} / --{bg}
                  </span>
                </td>
                <td className="py-1.5 text-right font-mono tabular">
                  {r ? `${r.toFixed(2).replace('.', ',')}:1` : '—'}
                  <span className={`ml-2 ${r && r >= 4.5 ? 'text-ok' : 'text-bad'}`}>
                    {r && r >= 4.5 ? 'AA' : 'bajo'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ColorSection() {
  return (
    <BenchSection
      id="color"
      title="Color"
      note="Pocos colores y todos con significado. Coral solo para EN DIRECTO y la acción principal; los colores de idioma solo identifican (punto, borde, anillo), nunca son fondo de texto."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Palette theme="dark" />
        <Palette theme="light" />
      </div>
    </BenchSection>
  );
}

const TYPE_SCALE = [
  ['display-xl · 96/100', 'font-display text-display-xl', 'Un guía, todos los idiomas'],
  ['display-l · 64/68', 'font-display text-display-l', 'Visita terminada'],
  ['display-m · 40/44', 'font-display text-display-m', 'Visita a la Catedral de Oviedo'],
  ['title · 24/30', 'text-title', 'Elige tu idioma'],
  ['body · 16/24', 'text-body', 'La traducción se genera automáticamente con IA. No grabamos tu voz ni la del guía.'],
  ['small · 14/20', 'text-small', 'Ponte los auriculares'],
  ['caption-mobile · 28/36', 'text-caption-mobile', 'with the Cross of the Angels and the Victory Cross'],
  ['caption-projector · 40/52', 'text-caption-projector', 'mit dem Engelskreuz und dem Siegeskreuz'],
] as const;

export function TypeSection() {
  return (
    <BenchSection
      id="tipografia"
      title="Tipografía"
      note="Instrument Serif para títulos de tour, landing y proyector; Atkinson Hyperlegible Next para UI y subtítulos; JetBrains Mono con cifras tabulares para métricas."
    >
      <div className="flex flex-col">
        {TYPE_SCALE.map(([label, cls, sample]) => (
          <div key={label} className="grid gap-2 border-b border-line py-4 md:grid-cols-[220px_1fr] md:items-baseline">
            <code className="font-mono text-small text-text-muted">{label}</code>
            <p className={`${cls} min-w-0 break-words`}>{sample}</p>
          </div>
        ))}
        <div className="grid gap-2 py-4 md:grid-cols-[220px_1fr] md:items-baseline">
          <code className="font-mono text-small text-text-muted">métrica · mono tabular</code>
          <p className="flex flex-wrap gap-x-8 font-mono text-display-m tabular">
            <span>1,8 s</span>
            <span>≈ 3,1 ¢</span>
            <span>
              <NumberTicker value={11} className="font-mono tabular text-text" /> oyentes
            </span>
          </p>
        </div>
      </div>
    </BenchSection>
  );
}

export function ControlsSection() {
  return (
    <BenchSection
      id="controles"
      title="Botones y campos"
      note="Una sola acción principal (coral) por pantalla. Alto mínimo 48 px; 56 px para el botón del oyente."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Specimen label="default · lg (56 px) — acción principal">
          <Button size="lg">Empezar a escuchar</Button>
        </Specimen>
        <Specimen label="secondary · outline · ghost">
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary">Mostrar QR</Button>
            <Button variant="outline">Pausar</Button>
            <Button variant="ghost">Cancelar</Button>
          </div>
        </Specimen>
        <Specimen label="destructive · disabled · icon">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="destructive">Terminar tour</Button>
            <Button disabled>Empezar a emitir</Button>
            <Button size="icon" variant="secondary" aria-label="Silenciar micrófono">
              <Mic />
            </Button>
          </div>
        </Specimen>
        <Specimen label="input · normal / inválido">
          <div className="flex w-full flex-col gap-2">
            <Input placeholder="Código del tour" aria-label="Código del tour (ejemplo)" />
            <Input defaultValue="OVI" aria-invalid aria-label="Código del tour (inválido)" />
          </div>
        </Specimen>
        <Specimen label="switch">
          <div className="flex items-center gap-3 text-body">
            <Switch id="bench-switch" defaultChecked />
            <label htmlFor="bench-switch">Voz original de fondo</label>
          </div>
        </Specimen>
        <Specimen label="skeleton · cargando con la forma real">
          <div className="flex w-full flex-col gap-3">
            <Skeleton className="h-9 w-4/5" />
            <Skeleton className="h-5 w-2/5" />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          </div>
        </Specimen>
      </div>
    </BenchSection>
  );
}

const WORDS = 'with the Cross of the Angels and the Victory Cross'.split(' ');
const CROSS = ['the symbol of Asturias.', 'le symbole des Asturies.', 'das Symbol Asturiens.'];

export function MotionSection() {
  const [run, setRun] = useState(0);
  const [idx, setIdx] = useState(0);
  const [count, setCount] = useState(3);
  return (
    <BenchSection
      id="movimiento"
      title="Movimiento"
      note="Presets de src/components/motion/presets.ts (BRIEFING §9.6). Solo transform y opacity; con movimiento reducido, solo opacidad."
    >
      <div className="flex justify-end">
        <Button variant="outline" onClick={() => setRun((r) => r + 1)}>
          <RotateCcw /> Repetir entradas
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="screenEnter · 220 ms, escalonado 40 ms">
          <div key={run} className="flex w-full flex-col gap-2">
            {['Visita a la Catedral', 'con Lucía', 'Elige tu idioma'].map((t, i) => (
              <motion.p key={t} variants={screenEnterVariants} initial="hidden" animate="shown" custom={i}>
                {t}
              </motion.p>
            ))}
          </div>
        </Specimen>
        <Specimen label="wordEnter · 120 ms, escalonado 20 ms">
          <p key={run} className="text-title">
            {WORDS.map((w, i) => (
              <motion.span
                // biome-ignore lint/suspicious/noArrayIndexKey: posición fija de la palabra
                key={i}
                className="inline-block"
                variants={wordEnterVariants}
                initial="hidden"
                animate="shown"
                custom={i}
              >
                {w}&nbsp;
              </motion.span>
            ))}
          </p>
        </Specimen>
        <Specimen label="crossFade · cambio de idioma, 220 ms">
          <button
            type="button"
            className="h-12 w-full text-title"
            onClick={() => setIdx((i) => (i + 1) % CROSS.length)}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={idx}
                variants={crossFadeVariants}
                initial="hidden"
                animate="shown"
                exit="exit"
                className="block"
              >
                {CROSS[idx]}
              </motion.span>
            </AnimatePresence>
          </button>
        </Specimen>
        <Specimen label="listenerSpring · nuevo oyente">
          <button
            type="button"
            className="flex h-24 w-full items-center justify-center gap-4"
            onClick={() => setCount((c) => c + 1)}
            aria-label="Simular un oyente nuevo"
          >
            <motion.span
              key={count}
              initial={{ scale: 0.6, opacity: 0.4 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={listenerSpring}
              className="size-16 rounded-full border-2 border-lang-en"
            />
            <span className="font-mono text-display-m tabular">{count}</span>
          </button>
        </Specimen>
      </div>
    </BenchSection>
  );
}
