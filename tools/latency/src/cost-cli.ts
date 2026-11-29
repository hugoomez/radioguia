// Informe de coste por tour (plan B §B09.3) a partir de un informe del banco ya guardado.
// Uso: pnpm --filter @radioguia/latency cost:report -- --from-report docs/reports/latency/<informe>.json
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { computeCostReport, renderCostMarkdown } from './cost-report';
import type { LatencyReport } from './report';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { 'from-report': { type: 'string' }, session: { type: 'string' } },
});

if (values.session) {
  console.error(
    '[cost] --session necesita el resumen de la sesión desde la API de A (aún no). Usa --from-report <json> del banco.',
  );
  process.exit(2);
}
const file = values['from-report'];
if (!file) {
  console.error('[cost] Uso: cost:report -- --from-report <informe del banco>.json');
  process.exit(2);
}
const report = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8')) as LatencyReport;
if (!report.costInput) {
  console.error('[cost] Ese informe no trae `costInput` (es anterior a B09).');
  process.exit(1);
}
const cost = computeCostReport(report.costInput);
console.log(
  renderCostMarkdown(cost, { minutes: report.meta.audio.seconds / 60, listeners: report.meta.listeners.connected }),
);
