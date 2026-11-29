'use client';

import type { Lang } from '@radioguia/contracts';
import type { LaneState, CaptionLine as Line } from '@radioguia/realtime-client';
import { Moon, Plus, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CaptionLane,
  CaptionLine,
  CaptionStack,
  CostTicker,
  EmptyState,
  LagMeter,
  LangChip,
  LiveDot,
  Logo,
  MicButton,
  PocketMode,
  QrPanel,
  SignalRings,
  SpeakingWave,
  StatusBanner,
} from '@/components/brand';
import { Button } from '@/components/ui/button';
import { BenchSection, Specimen } from './section';

const line = (seq: number, text: string, kind: Line['kind'] = 'final', lang: Lang = 'en', skipped = false): Line => ({
  lang,
  seq,
  text,
  kind,
  skipped,
  atMs: 0,
});

const SENTENCE = 'Inside the cathedral is the Holy Chamber, a World Heritage Site, with the Cross of the Angels.';
const HISTORY: Line[] = [
  line(1, 'Welcome to the Cathedral of San Salvador in Oviedo.'),
  line(2, 'We are in the heart of the old town, at the end of the Original Way,'),
  line(3, 'the first Way of St James, walked by King Alfonso II the Chaste in the ninth century.'),
];

/** Un parcial que crece palabra a palabra y se asienta en final (para ver CaptionLine animarse). */
function useGrowingLine(seq: number, text: string, stepMs = 260): Line {
  const words = text.split(' ');
  const [n, setN] = useState(1);
  useEffect(() => {
    const t = setInterval(() => setN((v) => (v > words.length + 6 ? 1 : v + 1)), stepMs);
    return () => clearInterval(t);
  }, [words.length, stepMs]);
  const shown = Math.min(n, words.length);
  return line(
    seq * 1000 + (n > words.length + 6 ? 1 : 0),
    words.slice(0, shown).join(' '),
    n > words.length ? 'final' : 'partial',
  );
}

const LANE = (lang: Lang, lagMs: number | null, listeners: number, current: Line, history: Line[]): LaneState => ({
  lang,
  listeners,
  current,
  history,
  status:
    lagMs == null
      ? null
      : {
          listeners,
          ttsActive: true,
          mode: 'normal',
          lagMs,
          lagP50Ms: lagMs,
          lagP95Ms: lagMs + 400,
          queueMs: 0,
          speed: 1,
          speaking: true,
        },
});

export function IdentitySection() {
  const [k, setK] = useState(0);
  return (
    <BenchSection
      id="identidad"
      title="Logo y LiveDot"
      note="La tilde de la í son tres arcos de señal (se dibujan en 600 ms al cargar)."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="Logo · animated">
          <div className="flex flex-col items-center gap-4">
            <Logo key={k} animated className="text-[56px]" />
            <Button variant="ghost" size="sm" onClick={() => setK((v) => v + 1)}>
              <RotateCcw /> Repetir
            </Button>
          </div>
        </Specimen>
        <Specimen label="LiveDot · live / paused / reconnecting · lg">
          <div className="flex flex-col items-start gap-4">
            <LiveDot state="live" />
            <LiveDot state="paused" />
            <LiveDot state="reconnecting" />
            <LiveDot state="live" size="lg" />
          </div>
        </Specimen>
      </div>
    </BenchSection>
  );
}

export function GuideControlsSection() {
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(true);
  useEffect(() => {
    const t = setInterval(() => setLevel(Math.max(0, Math.sin(Date.now() / 260) * 0.5 + Math.random() * 0.45)), 33);
    return () => clearInterval(t);
  }, []);
  return (
    <BenchSection
      id="guia"
      title="Micro, retraso y onda"
      note="Consola del guía. El anillo del micro es el nivel de voz en tiempo real; el medidor de retraso usa los umbrales LAG de los contratos."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Specimen label="MicButton · on (tócalo)">
          <MicButton level={level} state={muted ? 'muted' : 'on'} onToggle={() => setMuted((m) => !m)} />
        </Specimen>
        <Specimen label="MicButton · muted">
          <MicButton level={0} state="muted" />
        </Specimen>
        <Specimen label="MicButton · disabled">
          <MicButton level={0} state="disabled" />
        </Specimen>
        <Specimen label="MicButton · error">
          <MicButton level={0} state="error" label="Micrófono no disponible" />
        </Specimen>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="LagMeter · idle / ok 1,2 / ok 1,8 / warn 3,2 / bad 5,4">
          <div className="flex flex-col items-start gap-3">
            <LagMeter lagMs={null} />
            <LagMeter lagMs={1200} />
            <LagMeter lagMs={1834} />
            <LagMeter lagMs={3200} />
            <LagMeter lagMs={5400} size="lg" />
          </div>
        </Specimen>
        <Specimen label="SpeakingWave · on / off (tócalo: se apaga suave)">
          <button
            type="button"
            className="flex h-16 items-center gap-6"
            onClick={() => setSpeaking((s) => !s)}
            aria-label="Alternar traducción sonando"
          >
            <SpeakingWave active={speaking} lang="en" />
            <SpeakingWave active={speaking} lang="fr" />
            <SpeakingWave active={false} lang="de" />
          </button>
        </Specimen>
      </div>
    </BenchSection>
  );
}

export function LangSection() {
  const [sel, setSel] = useState<Lang>('fr');
  const [rings, setRings] = useState([
    { lang: 'en' as Lang, listeners: 3 },
    { lang: 'fr' as Lang, listeners: 2 },
    { lang: 'de' as Lang, listeners: 0 },
  ]);
  const add = () =>
    setRings((r) => {
      const i = Math.floor(Math.random() * r.length);
      return r.map((x, j) => (j === i ? { ...x, listeners: x.listeners + 1 } : x));
    });
  return (
    <BenchSection
      id="idiomas"
      title="Idiomas y oyentes"
      note="Endónimos, nunca banderas. El color del idioma solo como punto o anillo. Con 0 oyentes el anillo es discontinuo."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="LangChip · lg (64 px) · selected / normal / disabled">
          <div className="grid w-full grid-cols-2 gap-3">
            {(['en', 'fr', 'de', 'es'] as Lang[]).map((l) => (
              <LangChip key={l} lang={l} size="lg" selected={sel === l} onClick={() => setSel(l)} />
            ))}
            <LangChip lang="it" size="lg" disabled onClick={() => {}} />
            <LangChip lang="pt" size="lg" onClick={() => {}} />
          </div>
        </Specimen>
        <Specimen label="LangChip · etiqueta con contador / pista">
          <div className="flex flex-wrap gap-2">
            <LangChip lang="en" count={4} />
            <LangChip lang="de" count={0} size="sm" />
            <LangChip lang="es" hint="voz original" count={2} />
          </div>
        </Specimen>
        <Specimen label="SignalRings · oyentes por idioma (añade uno)" className="md:col-span-2">
          <div className="flex flex-wrap items-center gap-10">
            <SignalRings rings={rings} size={220} />
            <div className="flex flex-col gap-3">
              {rings.map((r) => (
                <LangChip key={r.lang} lang={r.lang} count={r.listeners} />
              ))}
              <Button variant="secondary" onClick={add}>
                <Plus /> Oyente nuevo
              </Button>
            </div>
          </div>
        </Specimen>
      </div>
    </BenchSection>
  );
}

export function CaptionSection() {
  const growing = useGrowingLine(4, SENTENCE);
  const fr = useGrowingLine(
    5,
    'Dans la cathédrale se trouve la Chambre sainte, avec la Croix des Anges et la Croix de la Victoire.',
    300,
  );
  return (
    <BenchSection
      id="subtitulos"
      title="Subtítulos"
      note="Las palabras nuevas entran con fade de 120 ms; las ya pintadas no se reaniman. Parcial en gris, final en texto; el color se asienta en 220 ms."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Specimen label="CaptionLine · partial">
          <CaptionLine line={line(10, 'with the Cross of the', 'partial')} className="text-title" animate={false} />
        </Specimen>
        <Specimen label="CaptionLine · final">
          <CaptionLine
            line={line(11, 'with the Cross of the Angels.', 'final')}
            className="text-title"
            animate={false}
          />
        </Specimen>
        <Specimen label="CaptionLine · skipped">
          <CaptionLine
            line={line(12, 'and the Victory Cross, the symbol of Asturias.', 'final', 'en', true)}
            className="text-title"
            animate={false}
          />
        </Specimen>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="CaptionStack · móvil 28 px, en vivo">
          <div className="h-[340px] w-full max-w-[390px] overflow-hidden">
            <CaptionStack current={growing} history={HISTORY} size={28} className="h-full" />
          </div>
        </Specimen>
        <Specimen label="CaptionStack · reconectando (atenuado 20 %)">
          <div className="h-[340px] w-full max-w-[390px] overflow-hidden">
            <CaptionStack current={HISTORY[2] ?? null} history={HISTORY} size={28} dim className="h-full" />
          </div>
        </Specimen>
      </div>
      <Specimen label="CaptionLane · proyector (40/52), es + fr">
        <div className="grid h-[460px] w-full grid-cols-2 gap-8">
          <CaptionLane
            lane={LANE('es', null, 2, line(20, 'Dentro de la catedral se guarda la Cámara Santa,', 'partial', 'es'), [
              line(19, 'el que recorrió el rey Alfonso II el Casto en el siglo IX.', 'final', 'es'),
            ])}
          />
          <CaptionLane
            lane={LANE('fr', 1900, 3, fr, [
              line(30, 'que parcourut le roi Alphonse II le Chaste au IXe siècle.', 'final', 'fr'),
            ])}
          />
        </div>
      </Specimen>
    </BenchSection>
  );
}

export function ShareSection() {
  return (
    <BenchSection
      id="qr"
      title="QR"
      note="Siempre negro sobre blanco con marco blanco, también en oscuro. Código en mono gigante con separación de letras."
    >
      <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
        <Specimen label="QrPanel · hero (aquí reducido)">
          <QrPanel variant="hero" joinCode="OVIEDO" joinUrl="https://radioguia.app/l/OVIEDO" qrSize="280px" />
        </Specimen>
        <div className="flex flex-col gap-4">
          <Specimen label="QrPanel · sheet">
            <QrPanel variant="sheet" joinCode="OVIEDO" joinUrl="https://radioguia.app/l/OVIEDO" qrSize="200px" />
          </Specimen>
          <Specimen label="QrPanel · corner">
            <QrPanel variant="corner" joinCode="OVIEDO" joinUrl="https://radioguia.app/l/OVIEDO" />
          </Specimen>
        </div>
      </div>
    </BenchSection>
  );
}

export function FeedbackSection() {
  const [usd, setUsd] = useState(0.031);
  const [pocket, setPocket] = useState(false);
  return (
    <BenchSection
      id="avisos"
      title="Avisos, coste y estados"
      note="El color dice la gravedad; el texto dice qué pasa y qué hacer."
    >
      <div className="flex flex-col gap-3">
        <StatusBanner tone="info">El guía ha hecho una pausa</StatusBanner>
        <StatusBanner tone="warn" title="Reconectando…">
          Los subtítulos siguen aquí; el sonido vuelve en cuanto haya red.
        </StatusBanner>
        <StatusBanner
          tone="error"
          title="La traducción no está disponible"
          action={
            <Button size="sm" variant="outline">
              Reintentar
            </Button>
          }
        >
          Los oyentes oyen tu voz original.
        </StatusBanner>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Specimen label="CostTicker · sube con number-ticker">
          <button
            type="button"
            className="h-20 text-display-m"
            onClick={() => setUsd((u) => u + 0.004)}
            aria-label="Sumar coste"
          >
            <CostTicker usd={usd} />
          </button>
        </Specimen>
        <Specimen label="PocketMode · capa negra (toca para salir)">
          <Button variant="secondary" onClick={() => setPocket(true)}>
            <Moon /> Probar modo bolsillo
          </Button>
          {pocket ? <PocketMode line={HISTORY[2] ?? null} onWake={() => setPocket(false)} /> : null}
        </Specimen>
      </div>
      <EmptyState
        title="Crea tu primer tour en un minuto"
        description="Título, idiomas y los nombres propios que dirás. Puedes empezar con el tour de ejemplo de la Catedral de Oviedo."
        action={
          <>
            <Button>Nuevo tour</Button>
            <Button variant="outline">Usar el tour de ejemplo</Button>
          </>
        }
      />
    </BenchSection>
  );
}
