import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export interface CreateDbOptions {
  /** Conexiones máximas del pool (por defecto 10; en serverless conviene 1–3). */
  max?: number;
}

/**
 * Cliente Drizzle sobre postgres.js. Sirve igual para Postgres local y para Neon con la URL *pooled*:
 * `prepare: false` porque el pooler de Neon (PgBouncer en modo transacción) no admite sentencias preparadas.
 */
export function createDb(url: string, options: CreateDbOptions = {}) {
  const client = postgres(url, { max: options.max ?? 10, prepare: false, onnotice: () => {} });
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;
/** Lo que reciben las funciones que pueden ir dentro o fuera de una transacción. */
export type DbOrTx = Db | Parameters<Parameters<Db['transaction']>[0]>[0];
