// pnpm db:seed — usuario demo y tour de Oviedo. Necesita SEED_DEMO_PASSWORD (nunca en el repo).
import { createDb } from '../src/client';
import { seed } from '../src/seed';

const url = process.env.DATABASE_URL;
const password = process.env.SEED_DEMO_PASSWORD;
if (!url) {
  console.error('DATABASE_URL no está definida.');
  process.exit(1);
}
if (!password) {
  console.error(
    'SEED_DEMO_PASSWORD no está definida: el seed aborta (la contraseña del usuario demo no va en el repo).',
  );
  process.exit(1);
}
const db = createDb(url, { max: 1 });
try {
  const r = await seed(db, password);
  console.log(`Seed listo: usuario ${r.userId}, tour ${r.tourId}, ${r.glossaryTerms} términos.`);
} finally {
  await db.$client.end();
}
