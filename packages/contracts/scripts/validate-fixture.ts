// Valida un JSON contra un esquema de los contratos (por defecto TimelineSchema).
// Uso: pnpm --filter @radioguia/contracts validate:fixture <ruta.json> [--schema NombreSchema]
// La ruta se resuelve desde donde se lanzó pnpm (INIT_CWD), no desde la carpeta del paquete.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { allSchemas } from '../src/schemas';

const args = process.argv.slice(2).filter((a) => a !== '--');
const schemaFlag = args.indexOf('--schema');
const schemaName = schemaFlag >= 0 ? args[schemaFlag + 1] : 'TimelineSchema';
const file = args.find((a, i) => !a.startsWith('--') && (schemaFlag < 0 || i !== schemaFlag + 1));
if (!file || !schemaName) {
  console.error('Uso: validate:fixture <ruta.json> [--schema NombreSchema]');
  process.exit(2);
}
const schema = allSchemas()[schemaName];
if (!schema) {
  console.error(`Esquema desconocido: ${schemaName}`);
  process.exit(2);
}
const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
const result = schema.safeParse(JSON.parse(readFileSync(path, 'utf8')));
if (result.success) {
  console.log(`OK ${path} cumple ${schemaName}`);
} else {
  console.error(`ERROR ${path} no cumple ${schemaName}:`);
  for (const issue of result.error.issues.slice(0, 30)) {
    console.error(`  - ${issue.path.join('.') || '(raíz)'}: ${issue.message}`);
  }
  process.exit(1);
}
