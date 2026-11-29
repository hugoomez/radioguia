// Coste de IA por sesión (BRIEFING §8.9), con los precios de `PRICING` (contratos):
//   costUsd = Σ flujos STT (horas abiertas × 0,12) + Σ idiomas (horas de audio TTS generado × 0,70)
// Con Cartesia, el TTS se cobra por caracteres (50 $/M). El contador del proyector (`status.costUsd`) empieza cuando
// la sesión está en directo con el micro del guía publicado; lo anterior (precalentado) se cuenta aparte.
import { PRICING } from '@radioguia/contracts';

export type TtsBilling = 'soniox' | 'cartesia' | 'mock';
export type CostPhase = 'prewarm' | 'live';

const H = 3_600_000;

export function sttCostUsd(streamHours: number): number {
  return streamHours * PRICING.sonioxSttUsdPerStreamHour;
}

export function ttsCostUsd(provider: TtsBilling, audioHours: number, chars: number): number {
  if (provider === 'cartesia') return (chars / 1_000_000) * PRICING.cartesiaUsdPerMillionChars;
  // mock: se valora como Soniox, para que el banco de pruebas dé cifras comparables.
  return audioHours * PRICING.sonioxTtsUsdPerAudioHour;
}

export interface CostBreakdown {
  /** Horas de flujo STT abiertas. */
  sttHours: number;
  /** Horas de audio TTS generado, por idioma. */
  ttsHours: Record<string, number>;
  ttsChars: Record<string, number>;
  sttUsd: number;
  ttsUsd: number;
  totalUsd: number;
}

export interface CostSnapshot {
  live: CostBreakdown;
  prewarm: CostBreakdown;
  /** Lo que ve el proyector: solo directo. */
  liveUsd: number;
  /** Lo que se gasta de verdad: directo + precalentado. */
  totalUsd: number;
  liveSince: number | null;
}

export interface CostMeterOptions {
  now: () => number;
  ttsProvider: TtsBilling;
}

/** Acumula el coste de una sesión: flujos STT abiertos (por tiempo) y audio TTS generado (por idioma). */
export class CostMeter {
  private readonly streams = new Map<string, { openedAt: number; closedAt: number | null }>();
  /** Tramos ya cerrados de flujos reabiertos (reconexión), para no perderlos. */
  private closedSpans: { from: number; to: number }[] = [];
  private readonly tts: Record<CostPhase, { hours: Record<string, number>; chars: Record<string, number> }> = {
    prewarm: { hours: {}, chars: {} },
    live: { hours: {}, chars: {} },
  };
  private liveSince: number | null = null;

  constructor(private readonly o: CostMeterOptions) {}

  get isLive(): boolean {
    return this.liveSince !== null;
  }

  openStream(id: string): void {
    const s = this.streams.get(id);
    if (s && s.closedAt === null) return;
    if (s?.closedAt !== null && s) this.closedSpans.push({ from: s.openedAt, to: s.closedAt });
    this.streams.set(id, { openedAt: this.o.now(), closedAt: null });
  }

  closeStream(id: string): void {
    const s = this.streams.get(id);
    if (s && s.closedAt === null) s.closedAt = this.o.now();
  }

  /** Empieza el directo (sesión `live` y micro del guía publicado). Idempotente. */
  startLive(): void {
    this.liveSince ??= this.o.now();
  }

  addTts(lang: string, seconds: number, chars: number, phase?: CostPhase): void {
    const p = phase ?? (this.isLive ? 'live' : 'prewarm');
    const t = this.tts[p];
    t.hours[lang] = (t.hours[lang] ?? 0) + seconds / 3600;
    t.chars[lang] = (t.chars[lang] ?? 0) + chars;
  }

  snapshot(): CostSnapshot {
    const now = this.o.now();
    const split = this.liveSince ?? Number.POSITIVE_INFINITY;
    let preMs = 0;
    let liveMs = 0;
    const spans = [
      ...this.closedSpans,
      ...[...this.streams.values()].map((s) => ({ from: s.openedAt, to: s.closedAt ?? now })),
    ];
    for (const { from, to } of spans) {
      preMs += Math.max(0, Math.min(to, split) - from);
      liveMs += Math.max(0, to - Math.max(from, split));
    }
    const breakdown = (sttMs: number, phase: CostPhase): CostBreakdown => {
      const { hours, chars } = this.tts[phase];
      const sttUsd = sttCostUsd(sttMs / H);
      const ttsUsd = Object.keys({ ...hours, ...chars }).reduce(
        (s, l) => s + ttsCostUsd(this.o.ttsProvider, hours[l] ?? 0, chars[l] ?? 0),
        0,
      );
      return {
        sttHours: sttMs / H,
        ttsHours: { ...hours },
        ttsChars: { ...chars },
        sttUsd,
        ttsUsd,
        totalUsd: sttUsd + ttsUsd,
      };
    };
    const live = breakdown(liveMs, 'live');
    const prewarm = breakdown(preMs, 'prewarm');
    return {
      live,
      prewarm,
      liveUsd: live.totalUsd,
      totalUsd: live.totalUsd + prewarm.totalUsd,
      liveSince: this.liveSince,
    };
  }
}

export interface TourEstimateInput {
  sessionMin: number;
  spokenMin: number;
  langs: number;
  ttsProvider?: TtsBilling;
  /** Horas de audio TTS por hora hablada (1 por defecto; el banco usa la medida). */
  ttsPerSpoken?: number;
  /** Caracteres por segundo de audio, para Cartesia (≈ 13,9: 150 000 caracteres en 3 h, §8.9). */
  charsPerAudioSecond?: number;
}

/** Estimación de §8.9: (idiomas + 1) flujos durante toda la sesión + TTS de lo hablado por idioma. */
export function estimateTour(i: TourEstimateInput): { sttUsd: number; ttsUsd: number; totalUsd: number } {
  const sttUsd = sttCostUsd((i.langs + 1) * (i.sessionMin / 60));
  const audioHours = i.langs * (i.spokenMin / 60) * (i.ttsPerSpoken ?? 1);
  const chars = audioHours * 3600 * (i.charsPerAudioSecond ?? 150_000 / (3 * 3600));
  const ttsUsd = ttsCostUsd(i.ttsProvider ?? 'soniox', audioHours, chars);
  return { sttUsd, ttsUsd, totalUsd: sttUsd + ttsUsd };
}

/** Coste de IA de una hora hablada por idioma (§8.9: 0,12 de STT + 0,70 de TTS = 0,82 $). */
export function costPerSpokenHourPerLang(ttsPerSpoken = 1): number {
  return PRICING.sonioxSttUsdPerStreamHour + ttsPerSpoken * PRICING.sonioxTtsUsdPerAudioHour;
}

/** Plan Guía (§8.9): horas de traducción al mes × (flujo `es` + idiomas × coste por hora e idioma). */
export function monthlyPlanCostUsd(hours: number, langs: number, ttsPerSpoken = 1): number {
  return hours * (PRICING.sonioxSttUsdPerStreamHour + langs * costPerSpokenHourPerLang(ttsPerSpoken));
}
