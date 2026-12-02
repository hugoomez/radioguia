// Métricas por idioma, veredicto contra BRIEFING §8.5 e informe Markdown + JSON (plan B §B08.3–4). Puro: sin E/S.
import type { CaptionEvent, TargetLang } from '@radioguia/contracts';
import { type EnvelopePoint, type MatchedOnset, matchOnsets, type OnsetMethod } from './audio-onset';
import { type CostInput, type CostReport, renderCostMarkdown } from './cost-report';
import { THRESHOLDS } from './thresholds';

export interface LangCapture {
  lang: TargetLang;
  /** Subtítulos recibidos (parciales y finales) de este idioma. */
  captions: CaptionEvent[];
  /** Envolvente de la pista tr-{lang} recibida. */
  envelope: EnvelopePoint[];
  /** Transiciones a `alert: lag_high` vistas en `status`. */
  lagHighAlerts: number;
  /** TTFB del TTS (del /metrics del worker), si se conoce. */
  ttfb?: { p50: number; p95: number } | undefined;
}

export interface RunMeta {
  startedAt: string;
  sha: string;
  label: string;
  environment: string;
  audio: { file: string; synthetic: boolean; seconds: number };
  listeners: { requested: number; connected: number; note?: string | undefined };
  engine: string;
  /** Desfase reloj local − reloj del worker (ms) y cómo se obtuvo. */
  clock: { offsetMs: number; method: 'rg.ping' | 'same-host' };
  config: Record<string, string | number>;
}

export interface LangResult {
  lang: TargetLang;
  segments: number;
  measured: number;
  methods: Record<OnsetMethod, number>;
  p50: number;
  p95: number;
  max: number;
  skippedPct: number;
  speedAvg: number;
  partialP50: number | null;
  /** Desde que el guía EMPIEZA a decir el segmento hasta que suena (lo que nota el oyente; *ear-voice span*). */
  evsP50: number;
  evsP95: number;
  /** Duración de la voz traducida / duración del original. */
  durationRatio: number | null;
  ttfbP50: number | null;
  ttfbP95: number | null;
  lagHighAlerts: number;
  /** Segundos de voz traducida que sonaron (para el coste). */
  ttsSeconds: number;
  ok: boolean;
  failures: string[];
}

export interface OriginalVoiceResult {
  delayMs: number | null;
  ok: boolean;
  note?: string;
}

export interface LatencyReport {
  meta: RunMeta;
  langs: LangResult[];
  original: OriginalVoiceResult;
  ok: boolean;
  failures: string[];
  /** B09: coste medido y extrapolado; `costInput` permite rehacerlo con `cost:report --from-report`. */
  cost?: CostReport;
  costInput?: CostInput;
}

/** Percentil por rango más cercano. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))] ?? 0;
}

const round = (n: number) => Math.round(n);

export function analyzeLang(c: LangCapture, clockOffsetMs: number): LangResult {
  const finals = c.captions.filter((x) => x.kind === 'final' && x.audio);
  const voiced = finals.filter((x) => x.audio && !x.audio.skipped);
  const skipped = finals.length - voiced.length;
  const matched: MatchedOnset[] = matchOnsets(
    voiced.map((x) => ({ seq: x.seq, expectedStart: (x.audio?.plannedStartMs ?? 0) + clockOffsetMs })),
    c.envelope,
  );
  const bySeq = new Map(matched.map((m) => [m.seq, m]));
  const lags: number[] = [];
  const evs: number[] = [];
  const methods: Record<OnsetMethod, number> = { onset: 0, contiguous: 0, planned: 0 };
  for (const f of voiced) {
    const m = bySeq.get(f.seq);
    if (!m || f.srcEndMs === undefined) continue;
    methods[m.method] += 1;
    lags.push(m.start - (f.srcEndMs + clockOffsetMs));
    if (f.srcStartMs !== undefined) evs.push(m.start - (f.srcStartMs + clockOffsetMs));
  }
  // Parciales: primer parcial de cada seq frente al fin del original de ese seq.
  const firstPartial = new Map<number, number>();
  for (const x of c.captions) {
    if (x.kind === 'partial' && !firstPartial.has(x.seq)) firstPartial.set(x.seq, x.emittedAtMs);
  }
  const partialLags = finals.flatMap((f) => {
    const t = firstPartial.get(f.seq);
    return t !== undefined && f.srcEndMs !== undefined ? [t - f.srcEndMs] : [];
  });
  const srcMs = finals.reduce((s, f) => s + Math.max(0, (f.srcEndMs ?? 0) - (f.srcStartMs ?? f.srcEndMs ?? 0)), 0);
  const ttsMs = voiced.reduce((s, f) => s + (f.audio?.durationMs ?? 0), 0);
  const speedAvg = voiced.length ? voiced.reduce((s, f) => s + (f.audio?.speed ?? 1), 0) / voiced.length : 0;
  const r: LangResult = {
    lang: c.lang,
    segments: finals.length,
    measured: lags.length,
    methods,
    p50: round(percentile(lags, 50)),
    p95: round(percentile(lags, 95)),
    max: round(lags.length ? Math.max(...lags) : 0),
    skippedPct: finals.length ? Math.round((skipped / finals.length) * 1000) / 10 : 0,
    speedAvg: Math.round(speedAvg * 100) / 100,
    partialP50: partialLags.length ? round(percentile(partialLags, 50)) : null,
    evsP50: round(percentile(evs, 50)),
    evsP95: round(percentile(evs, 95)),
    durationRatio: srcMs > 0 ? Math.round((ttsMs / srcMs) * 100) / 100 : null,
    ttfbP50: c.ttfb ? round(c.ttfb.p50) : null,
    ttfbP95: c.ttfb ? round(c.ttfb.p95) : null,
    lagHighAlerts: c.lagHighAlerts,
    ttsSeconds: Math.round(ttsMs / 100) / 10,
    ok: true,
    failures: [],
  };
  const fail = (cond: boolean, why: string) => {
    if (cond) r.failures.push(why);
  };
  fail(r.measured === 0, 'sin segmentos medidos');
  fail(r.p50 >= THRESHOLDS.p50Ms, `p50 ${r.p50} ≥ ${THRESHOLDS.p50Ms}`);
  fail(r.p95 >= THRESHOLDS.p95Ms, `p95 ${r.p95} ≥ ${THRESHOLDS.p95Ms}`);
  fail(r.max >= THRESHOLDS.maxMs, `máx ${r.max} ≥ ${THRESHOLDS.maxMs}`);
  fail(r.skippedPct >= THRESHOLDS.skippedPct, `descartados ${r.skippedPct} % ≥ ${THRESHOLDS.skippedPct} %`);
  fail(r.speedAvg > THRESHOLDS.speedAvg, `velocidad media ${r.speedAvg} > ${THRESHOLDS.speedAvg}`);
  r.ok = r.failures.length === 0;
  return r;
}

export function buildReport(meta: RunMeta, langs: LangCapture[], originalDelayMs: number | null): LatencyReport {
  const results = langs.map((l) => analyzeLang(l, meta.clock.offsetMs));
  const original: OriginalVoiceResult =
    originalDelayMs === null
      ? { delayMs: null, ok: false, note: 'no se pudo alinear el WAV con guide-mic' }
      : { delayMs: round(originalDelayMs), ok: originalDelayMs < THRESHOLDS.originalVoiceMs };
  const failures = [
    ...results.flatMap((r) => r.failures.map((f) => `${r.lang}: ${f}`)),
    ...(original.ok
      ? []
      : [
          original.delayMs === null
            ? 'es: voz original sin medir'
            : `es: voz original ${original.delayMs} ms ≥ ${THRESHOLDS.originalVoiceMs}`,
        ]),
  ];
  return { meta, langs: results, original, ok: failures.length === 0, failures };
}

const cell = (v: number | null | undefined, suffix = '') => (v === null || v === undefined ? '—' : `${v}${suffix}`);

export function renderMarkdown(r: LatencyReport): string {
  const m = r.meta;
  const date = `${m.startedAt.slice(0, 16).replace('T', ' ')} UTC`;
  const lines = [
    `# Retraso — ${date} — ${m.sha} — ${m.environment} — audio: ${m.audio.synthetic ? 'sintético' : 'real'} — oyentes: ${m.listeners.connected}`,
    '',
    `Etiqueta: ${m.label} · motor: ${m.engine} · audio: \`${m.audio.file}\` (${m.audio.seconds} s) · reloj: ${m.clock.method} (desfase ${m.clock.offsetMs} ms)`,
  ];
  if (m.audio.synthetic)
    lines.push('', '> ⚠️ Audio **sintético**: es más limpio que una voz real; el resultado es optimista.');
  if (m.listeners.note) lines.push('', `> Oyentes: ${m.listeners.note}`);
  lines.push(
    '',
    '| lang | segments | p50 ms | p95 ms | max ms | skipped % | speed avg | partial p50 ms | ttfb p95 ms | ✅/❌ |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    `| es (voz original) | — | ${cell(r.original.delayMs)} | — | — | — | — | — | — | ${r.original.ok ? '✅' : '❌'} |`,
  );
  for (const l of r.langs) {
    lines.push(
      `| ${l.lang} | ${l.segments} | ${l.p50} | ${l.p95} | ${l.max} | ${l.skippedPct} | ${l.speedAvg} | ${cell(l.partialP50)} | ${cell(l.ttfbP95)} | ${l.ok ? '✅' : '❌'} |`,
    );
  }
  lines.push(
    '',
    '### Detalle',
    '',
    '| lang | medidos | inicio detectado / pegado al anterior / previsto | desde el INICIO p50 / p95 ms | voz traducida ÷ original | ttfb p50 ms | alertas lag_high |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const l of r.langs) {
    lines.push(
      `| ${l.lang} | ${l.measured} | ${l.methods.onset} / ${l.methods.contiguous} / ${l.methods.planned} | ${l.evsP50} / ${l.evsP95} | ${cell(l.durationRatio)} | ${cell(l.ttfbP50)} | ${l.lagHighAlerts} |`,
    );
  }
  lines.push(
    '',
    ...(r.cost
      ? [renderCostMarkdown(r.cost, { minutes: m.audio.seconds / 60, listeners: m.listeners.connected })]
      : ['## Coste', '', '(sin datos de coste)']),
    '',
    `## Veredicto: ${r.ok ? '✅ cumple §8.5' : `❌ no cumple (${r.failures.join('; ')})`}`,
    '',
    '## Configuración',
    '',
    ...Object.entries(m.config).map(([k, v]) => `- ${k}: ${v}`),
    '',
    `Objetivos (§8.5): p50 < ${THRESHOLDS.p50Ms} ms · p95 < ${THRESHOLDS.p95Ms} ms · máx < ${THRESHOLDS.maxMs} ms · descartados < ${THRESHOLDS.skippedPct} % · velocidad media ≤ ${THRESHOLDS.speedAvg} · voz original < ${THRESHOLDS.originalVoiceMs} ms. Retraso = inicio del audio recibido − fin del original (srcEndMs, ya con UPLINK_MS).`,
    '',
  );
  return lines.join('\n');
}

/** Nombre del informe: <AAAAMMDD-HHMM>-<sha7>-<label>. */
export function reportBaseName(startedAt: Date, sha: string, label: string): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const d = startedAt;
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  const safe =
    label
      .replace(/[^a-z0-9-]+/gi, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'run';
  return `${stamp}-${sha.slice(0, 7)}-${safe}`;
}
