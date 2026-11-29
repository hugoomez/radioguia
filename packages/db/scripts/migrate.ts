// pnpm db:migrate — aplica las migraciones contra DATABASE_URL.
import { runMigrations } from '../src/migrate';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL no está definida.');
  process.exit(1);
}
await runMigrations(url);
console.log('Migraciones aplicadas.');
