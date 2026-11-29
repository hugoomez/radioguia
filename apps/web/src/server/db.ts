import { createDb, type Db } from '@radioguia/db';
import { env } from './env';

// Un solo pool por proceso (y por recarga en caliente de `next dev`).
const g = globalThis as unknown as { __rgDb?: { url: string; db: Db } };

export function getDb(): Db {
  const url = env.databaseUrl;
  if (g.__rgDb?.url !== url) {
    // En serverless (Vercel) cada instancia atiende pocas peticiones a la vez: pool pequeño.
    g.__rgDb = { url, db: createDb(url, { max: process.env.VERCEL ? 3 : 10 }) };
  }
  return g.__rgDb.db;
}

/** Solo para tests: cierra el pool y olvida el cliente. */
export async function resetDbForTests(): Promise<void> {
  const cur = g.__rgDb;
  g.__rgDb = undefined;
  await cur?.db.$client.end();
}
