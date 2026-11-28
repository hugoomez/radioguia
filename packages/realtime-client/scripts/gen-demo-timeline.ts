// Copia fixtures/captions/demo-catedral.json a src/mock/demo-timeline.ts para que el navegador no dependa
// de rutas fuera del paquete. Se ejecuta con `pnpm --filter @radioguia/realtime-client gen:timeline`;
// test/demo-timeline-sync.test.ts falla si la copia se queda atrás del fixture.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TimelineSchema } from '@radioguia/contracts';

const src = fileURLToPath(new URL('../../../fixtures/captions/demo-catedral.json', import.meta.url));
const out = fileURLToPath(new URL('../src/mock/demo-timeline.ts', import.meta.url));
const timeline = TimelineSchema.parse(JSON.parse(readFileSync(src, 'utf8')));
writeFileSync(
  out,
  `// GENERADO por scripts/gen-demo-timeline.ts desde fixtures/captions/demo-catedral.json. No editar a mano.\nimport type { Timeline } from '@radioguia/contracts';\n\nexport const DEMO_TIMELINE: Timeline = ${JSON.stringify(timeline)};\n`,
);
console.log(`demo-timeline.ts: ${timeline.entries.length} eventos`);
