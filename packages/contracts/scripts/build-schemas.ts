// Genera packages/contracts/schema/<Nombre>.json con z.toJSONSchema() para cada esquema exportado.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allSchemas, toJsonSchema } from '../src/schemas';

const outDir = fileURLToPath(new URL('../schema/', import.meta.url));
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const schemas = allSchemas();
for (const [name, schema] of Object.entries(schemas)) {
  writeFileSync(`${outDir}${name}.json`, `${JSON.stringify(toJsonSchema(name, schema), null, 2)}\n`);
}
console.log(`contracts: ${Object.keys(schemas).length} JSON Schema en schema/`);
