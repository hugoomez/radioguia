// Informe Markdown + JSON (formato en docs/reports/loadtest/README.md).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { LoadtestArgs } from './args';
import { type Aggregate, allOk, type BotResult, type Criterion, criteria } from './stats';

const sec = (ms: number | null) => (ms === null ? 'n/d' : `${(ms / 1000).toFixed(2)} s`);

export function renderMarkdown(
  args: LoadtestArgs,
  agg: Aggregate,
  crit: Criterion[],
  meta: { startedAt: Date; commit: string; workerVersion: string; incidents: string[] },
): string {
  const icon = (c: Criterion) => (c.ok === null ? '➖' : c.ok ? '✅' : '❌');
  const cmd = [
    'pnpm loadtest --',
    `--api ${args.api}`,
    `--code ${args.code}`,
    `--listeners ${args.listeners}`,
    `--langs ${args.langs.map((l) => `${l.lang}:${l.count}`).join(',')}`,
    `--duration ${args.durationSec}`,
    ...(args.chaos > 0 ? [`--chaos ${args.chaos}`] : []),
    `--procs ${args.procs}`,
  ].join(' ');
  const lines = [
    `# Prueba de carga · ${args.env} · ${meta.startedAt.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    '',
    `- Comando: \`${cmd}\``,
    `- Commit: ${meta.commit} · Worker: ${meta.workerVersion} · LiveKit: ${(process.env.LIVEKIT_URL ?? 'n/d').replace(/\/\/[^@]*@/, '//')}`,
    `- Resultado: ${allOk(crit) ? '✅ todos los criterios' : '❌ hay criterios sin cumplir'}`,
    '',
    '## Criterios',
    '',
    '| Criterio | Objetivo | Resultado | |',
    '| --- | --- | --- | --- |',
    ...crit.map((c) => `| ${c.name} | ${c.target} | ${c.value} | ${icon(c)} |`),
    '',
    '## Resumen',
    '',
    `- Bots: ${agg.bots} (máx. a la vez ${agg.maxConcurrent}); unión p50 ${sec(agg.joinP50)}, p95 ${sec(agg.joinP95)}`,
    `- Primera trama con energía: p50 ${sec(agg.firstAudioP50)}, p95 ${sec(agg.firstAudioP95)}`,
    `- Subtítulos finales: ${agg.finalsPerMinute.toFixed(1)} / min / bot; retraso p50 ${sec(agg.captionDelayP50)}, p95 ${sec(agg.captionDelayP95)}`,
    `- Reconexiones: ${agg.reconnections}; recuperación p95 ${sec(agg.recoveryP95)}; bots perdidos ${agg.lostBots}`,
    '',
    '## Por idioma',
    '',
    '| Idioma | Bots | Primera trama p50/p95 | Finales/min | Retraso subtítulos p50/p95 |',
    '| --- | --- | --- | --- | --- |',
    ...Object.entries(agg.byLang).map(
      ([l, v]) =>
        `| ${l} | ${v.bots} | ${sec(v.firstAudioP50)} / ${sec(v.firstAudioP95)} | ${v.finalsPerMinute.toFixed(1)} | ${sec(v.delayP50)} / ${sec(v.delayP95)} |`,
    ),
    '',
    '## Incidencias',
    '',
    ...(meta.incidents.length ? meta.incidents.map((i) => `- ${i}`) : ['- Ninguna.']),
    '',
  ];
  return lines.join('\n');
}

export async function writeReport(
  args: LoadtestArgs,
  agg: Aggregate,
  results: BotResult[],
  meta: { startedAt: Date; commit: string; workerVersion: string; incidents: string[] },
): Promise<{ md: string; json: string; ok: boolean; criteria: Criterion[] }> {
  const crit = criteria(agg, { chaos: args.chaos });
  const stamp = meta.startedAt.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const base = path.join(args.out, `${stamp}-${args.env}`);
  await mkdir(args.out, { recursive: true });
  const md = `${base}.md`;
  const json = `${base}.json`;
  await writeFile(md, renderMarkdown(args, agg, crit, meta));
  await writeFile(json, `${JSON.stringify({ args, meta, aggregate: agg, criteria: crit, bots: results }, null, 2)}\n`);
  return { md, json, ok: allOk(crit), criteria: crit };
}
