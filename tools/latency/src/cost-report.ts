// Informe de coste por tour (plan B §B09.3; BRIEFING §8.9), generado al final de cada ejecución del banco.
// No convierte divisas: los precios de IA están en dólares y la cuota del plan en euros.
import { PRICING } from '@radioguia/contracts';
import {
  costPerSpokenHourPerLang,
  estimateTour,
  monthlyPlanCostUsd,
  sttCostUsd,
  type TtsBilling,
  ttsCostUsd,
} from '@radioguia/pipeline';

export interface CostInput {
  /** Duración de la sesión medida (s): de `start` a `stop`. */
  sessionSeconds: number;
  /** Audio del guía publicado (s). */
  spokenSeconds: number;
  /** Segundos de voz traducida generada por idioma (suma de `audio.durationMs` de los finales que sonaron). */
  langs: { lang: string; ttsSeconds: number }[];
  listeners: number;
  ttsProvider: TtsBilling;
  /** Último `status.costUsd` que publicó el worker (solo directo), para contrastar. */
  workerCostUsd?: number | null | undefined;
}

export interface CostReport {
  measured: {
    sttStreams: number;
    sttHoursPerStream: number;
    sttUsd: number;
    tts: { lang: string; hours: number; usd: number }[];
    ttsUsd: number;
    totalUsd: number;
    workerCostUsd: number | null;
  };
  /** Horas de voz generada por hora hablada (media de los idiomas). */
  ttsPerSpoken: number;
  tour: {
    sessionMin: number;
    spokenMin: number;
    langs: number;
    measuredUsd: number;
    briefingUsd: number;
    perListenerUsd: Record<10 | 30 | 60, number>;
  };
  perSpokenHourPerLangUsd: number;
  planGuia: { hours: number; langs: number; aiUsd: number; feeEur: number };
}

const TOUR = { sessionMin: 90, spokenMin: 60 } as const;
const PLAN_GUIA = { hours: 5, langs: 2, feeEur: 39 } as const;

export function computeCostReport(i: CostInput): CostReport {
  const streams = i.langs.length + 1;
  const sttHoursPerStream = i.sessionSeconds / 3600;
  const sttUsd = sttCostUsd(streams * sttHoursPerStream);
  // Sin el texto, Cartesia se estima con ≈ 13,9 caracteres por segundo de audio (§8.9).
  const tts = i.langs.map((l) => {
    const hours = l.ttsSeconds / 3600;
    return { lang: l.lang, hours, usd: ttsCostUsd(i.ttsProvider, hours, l.ttsSeconds * (150_000 / (3 * 3600))) };
  });
  const ttsUsd = tts.reduce((s, t) => s + t.usd, 0);
  const spoken = Math.max(1, i.spokenSeconds);
  const ttsPerSpoken =
    i.langs.length === 0 ? 1 : i.langs.reduce((s, l) => s + l.ttsSeconds, 0) / (i.langs.length * spoken);
  const langs = Math.max(1, i.langs.length);
  const provider = i.ttsProvider === 'mock' ? 'soniox' : i.ttsProvider;
  const measuredTour = estimateTour({ ...TOUR, langs, ttsProvider: provider, ttsPerSpoken }).totalUsd;
  return {
    measured: {
      sttStreams: streams,
      sttHoursPerStream,
      sttUsd,
      tts,
      ttsUsd,
      totalUsd: sttUsd + ttsUsd,
      workerCostUsd: i.workerCostUsd ?? null,
    },
    ttsPerSpoken,
    tour: {
      ...TOUR,
      langs,
      measuredUsd: measuredTour,
      briefingUsd: estimateTour({ ...TOUR, langs }).totalUsd,
      perListenerUsd: { 10: measuredTour / 10, 30: measuredTour / 30, 60: measuredTour / 60 },
    },
    perSpokenHourPerLangUsd: costPerSpokenHourPerLang(ttsPerSpoken),
    planGuia: { ...PLAN_GUIA, aiUsd: monthlyPlanCostUsd(PLAN_GUIA.hours, PLAN_GUIA.langs, ttsPerSpoken) },
  };
}

const usd = (n: number, d = 3) => `${n.toFixed(d).replace('.', ',')} $`;
const num = (n: number, d = 3) => n.toFixed(d).replace('.', ',');

export function renderCostMarkdown(r: CostReport, ctx: { minutes: number; listeners: number }): string {
  const m = r.measured;
  const lines = [
    `## Coste medido en esta ejecución (${num(ctx.minutes, 1)} min, ${m.tts.length} idiomas, ${ctx.listeners} oyentes)`,
    '',
    '| componente | unidades | coste |',
    '| --- | --- | --- |',
    `| STT+traducción | ${m.sttStreams} flujos × ${num(m.sttHoursPerStream)} h | ${usd(m.sttUsd)} |`,
    `| TTS | ${m.tts.map((t) => `${t.lang} ${num(t.hours)} h`).join(', ')} | ${usd(m.ttsUsd)} |`,
    `| total | | ${usd(m.totalUsd)} |`,
  ];
  if (m.workerCostUsd !== null) {
    lines.push('', `Contador del worker (\`status.costUsd\`, solo directo): ${usd(m.workerCostUsd)}.`);
  }
  lines.push(
    '',
    `## Extrapolación a un tour tipo (§8.9: ${r.tour.sessionMin} min de sesión, ${r.tour.spokenMin} min hablados, ${r.tour.langs} idiomas)`,
    '',
    '| escenario | coste |',
    '| --- | --- |',
    `| medido (ratio TTS/hablado de esta ejecución: ${num(r.ttsPerSpoken, 2)}) | ${usd(r.tour.measuredUsd, 2)} |`,
    `| estimación del briefing | ${usd(r.tour.briefingUsd, 2)} |`,
    `| por oyente con 10 / 30 / 60 oyentes | ${usd(r.tour.perListenerUsd[10])} / ${usd(r.tour.perListenerUsd[30])} / ${usd(r.tour.perListenerUsd[60])} |`,
    '',
    `## Coste por hora hablada e idioma: ${usd(r.perSpokenHourPerLangUsd, 2)} (briefing: ${usd(costPerSpokenHourPerLang(), 2)})`,
    '',
    `## Margen del plan Guía (${r.planGuia.feeEur} €/mes, ${r.planGuia.hours} h × ${r.planGuia.langs} idiomas): coste IA ${usd(r.planGuia.aiUsd, 2)}`,
    '',
    `Precios de \`PRICING\` (${PRICING.updatedAt}): STT ${PRICING.sonioxSttUsdPerStreamHour} $/h por flujo, TTS ${PRICING.sonioxTtsUsdPerAudioHour} $/h de audio, Cartesia ${PRICING.cartesiaUsdPerMillionChars} $/M caracteres. Sin conversión de divisas: los costes de IA en dólares y la cuota en euros.`,
  );
  return lines.join('\n');
}
