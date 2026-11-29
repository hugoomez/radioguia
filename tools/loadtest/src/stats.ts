// Estadísticas y criterios de la prueba de carga (plan A15).

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? null;
}

/** Lo que mide cada bot. Tiempos en ms. */
export interface BotResult {
  id: string;
  lang: string;
  joined: boolean;
  joinError: string | null;
  joinMs: number | null;
  firstAudioMs: number | null;
  gaps: number;
  activeMinutes: number;
  finals: number;
  captionDelaysMs: number[];
  reconnections: number;
  recoveriesMs: number[];
  lostAfterChaos: boolean;
  peakConnected: boolean;
}

export interface Aggregate {
  bots: number;
  maxConcurrent: number;
  failedJoins: number;
  joinP50: number | null;
  joinP95: number | null;
  firstAudioP50: number | null;
  firstAudioP95: number | null;
  gapsPerBotMinute: number;
  finalsPerMinute: number;
  captionDelayP50: number | null;
  captionDelayP95: number | null;
  reconnections: number;
  recoveryP95: number | null;
  lostBots: number;
  workerCpuPct: number | null;
  byLang: Record<
    string,
    {
      bots: number;
      firstAudioP50: number | null;
      firstAudioP95: number | null;
      finalsPerMinute: number;
      delayP50: number | null;
      delayP95: number | null;
    }
  >;
}

export function aggregate(
  results: BotResult[],
  maxConcurrent: number,
  durationSec: number,
  workerCpuPct: number | null,
): Aggregate {
  const joined = results.filter((r) => r.joined);
  const minutes = Math.max(durationSec / 60, 1 / 60);
  const botMinutes = joined.reduce((a, r) => a + r.activeMinutes, 0) || 1;
  const byLang: Aggregate['byLang'] = {};
  for (const lang of [...new Set(results.map((r) => r.lang))].sort()) {
    const rs = joined.filter((r) => r.lang === lang);
    const delays = rs.flatMap((r) => r.captionDelaysMs);
    byLang[lang] = {
      bots: results.filter((r) => r.lang === lang).length,
      firstAudioP50: percentile(
        rs.flatMap((r) => (r.firstAudioMs === null ? [] : [r.firstAudioMs])),
        50,
      ),
      firstAudioP95: percentile(
        rs.flatMap((r) => (r.firstAudioMs === null ? [] : [r.firstAudioMs])),
        95,
      ),
      finalsPerMinute: rs.length ? rs.reduce((a, r) => a + r.finals, 0) / rs.length / minutes : 0,
      delayP50: percentile(delays, 50),
      delayP95: percentile(delays, 95),
    };
  }
  const firstAudio = joined.flatMap((r) => (r.firstAudioMs === null ? [] : [r.firstAudioMs]));
  const joins = joined.flatMap((r) => (r.joinMs === null ? [] : [r.joinMs]));
  const delays = joined.flatMap((r) => r.captionDelaysMs);
  return {
    bots: results.length,
    maxConcurrent,
    failedJoins: results.filter((r) => !r.joined).length,
    joinP50: percentile(joins, 50),
    joinP95: percentile(joins, 95),
    firstAudioP50: percentile(firstAudio, 50),
    firstAudioP95: percentile(firstAudio, 95),
    gapsPerBotMinute: joined.reduce((a, r) => a + r.gaps, 0) / botMinutes,
    finalsPerMinute: joined.length ? joined.reduce((a, r) => a + r.finals, 0) / joined.length / minutes : 0,
    captionDelayP50: percentile(delays, 50),
    captionDelayP95: percentile(delays, 95),
    reconnections: results.reduce((a, r) => a + r.reconnections, 0),
    recoveryP95: percentile(
      results.flatMap((r) => r.recoveriesMs),
      95,
    ),
    lostBots: results.filter((r) => r.lostAfterChaos).length,
    workerCpuPct,
    byLang,
  };
}

export interface Criterion {
  name: string;
  target: string;
  value: string;
  ok: boolean | null; // null = no aplica / sin dato
}

export function criteria(a: Aggregate, opts: { chaos: number; minBots?: number }): Criterion[] {
  const s = (ms: number | null) => (ms === null ? 'n/d' : `${(ms / 1000).toFixed(2)} s`);
  const minBots = opts.minBots ?? 30;
  const list: Criterion[] = [
    {
      name: 'Bots conectados a la vez',
      target: `≥ ${minBots}`,
      value: String(a.maxConcurrent),
      ok: a.maxConcurrent >= minBots,
    },
    { name: 'Uniones fallidas', target: '0', value: String(a.failedJoins), ok: a.failedJoins === 0 },
    { name: 'p95 de unión', target: '< 5 s', value: s(a.joinP95), ok: a.joinP95 !== null && a.joinP95 < 5000 },
    {
      name: 'Huecos de audio > 200 ms',
      target: '< 1 / min / bot',
      value: a.gapsPerBotMinute.toFixed(2),
      ok: a.gapsPerBotMinute < 1,
    },
  ];
  if (opts.chaos > 0) {
    list.push(
      {
        name: 'Recuperación con caos (p95)',
        target: '< 5 s',
        value: s(a.recoveryP95),
        ok: a.recoveryP95 !== null && a.recoveryP95 < 5000,
      },
      { name: 'Bots perdidos con caos', target: '0', value: String(a.lostBots), ok: a.lostBots === 0 },
    );
  }
  list.push({
    name: 'CPU del worker',
    target: '< 70 %',
    value: a.workerCpuPct === null ? 'n/d' : `${a.workerCpuPct.toFixed(0)} %`,
    ok: a.workerCpuPct === null ? null : a.workerCpuPct < 70,
  });
  return list;
}

export const allOk = (cs: Criterion[]) => cs.every((c) => c.ok !== false);
