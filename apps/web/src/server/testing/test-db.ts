// Base de datos efímera para los tests de route handlers: crea una BD vacía, aplica las migraciones y apunta
// DATABASE_URL a ella. Sin DATABASE_URL (máquina sin Postgres) los tests se saltan, salvo en CI, donde fallan.
import { randomBytes } from 'node:crypto';
import { runMigrations } from '@radioguia/db/migrate';
import postgres from 'postgres';
import { resetDbForTests } from '../db';

export const HAS_DB = Boolean(process.env.DATABASE_URL);
if (!HAS_DB && process.env.CI) throw new Error('En CI hace falta DATABASE_URL para los tests de la API');

export interface TestDb {
  url: string;
  drop(): Promise<void>;
}

export async function createTestDb(): Promise<TestDb> {
  const base = process.env.DATABASE_URL as string;
  const name = `rg_web_${randomBytes(4).toString('hex')}`;
  const admin = postgres(base, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  const u = new URL(base);
  u.pathname = `/${name}`;
  const url = u.toString();
  await runMigrations(url);
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = url;
  await resetDbForTests();
  return {
    url,
    async drop() {
      await resetDbForTests();
      process.env.DATABASE_URL = previous;
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

export const TEST_APP_URL = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';

export interface ReqInit {
  method?: string;
  body?: unknown;
  cookie?: string;
  headers?: HeadersInit;
}

/** Petición a un handler con la cookie y el Origin que pondría el navegador. */
export function req(path: string, init: ReqInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set('origin', TEST_APP_URL);
  if (init.body !== undefined) headers.set('content-type', 'application/json');
  if (init.cookie) headers.set('cookie', init.cookie);
  return new Request(new URL(path, TEST_APP_URL), {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

/** `name=value; name2=value2` a partir de los Set-Cookie de una respuesta. */
export function cookieFrom(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

/** Params de un route handler dinámico de Next 16 (`{ params: Promise<…> }`). */
export function ctx<P extends Record<string, string>>(params: P): { params: Promise<P> } {
  return { params: Promise.resolve(params) };
}
