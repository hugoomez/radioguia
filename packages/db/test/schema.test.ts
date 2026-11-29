// Pruebas contra Postgres real (A01). En CI el job `test` tiene el service de Postgres y DATABASE_URL; en local,
// `pnpm infra:up`. Cada ejecución crea una base de datos vacía, aplica las migraciones desde cero y la borra al final.
import { randomBytes } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  broadcastSession,
  createDb,
  type Db,
  DEMO_TOUR_ID,
  DEMO_USER,
  glossaryTerm,
  guideProfile,
  newId,
  normalizeTerm,
  schema,
  tour,
} from '../src/index';
import { runMigrations } from '../src/migrate';
import { seed } from '../src/seed';

const BASE_URL = process.env.DATABASE_URL;
if (!BASE_URL && process.env.CI) throw new Error('En CI hace falta DATABASE_URL para las pruebas de @radioguia/db');

describe.skipIf(!BASE_URL)('esquema contra Postgres', () => {
  const dbName = `rg_test_${randomBytes(4).toString('hex')}`;
  let admin: postgres.Sql;
  let url: string;
  let db: Db;

  beforeAll(async () => {
    admin = postgres(BASE_URL as string, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create database ${dbName}`);
    const u = new URL(BASE_URL as string);
    u.pathname = `/${dbName}`;
    url = u.toString();
    await runMigrations(url);
    db = createDb(url, { max: 2 });
  }, 60_000);

  afterAll(async () => {
    await db?.$client.end();
    await admin?.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin?.end();
  });

  it('las migraciones son idempotentes', async () => {
    await expect(runMigrations(url)).resolves.toBeUndefined();
  });

  it('el seed crea usuario demo, perfil demo, tour y glosario, y es idempotente', async () => {
    const first = await seed(db, 'local-only');
    const second = await seed(db, 'local-only-2');
    expect(second).toEqual(first);
    expect(first.glossaryTerms).toBeGreaterThan(10);

    const [users] = await db.select({ n: count() }).from(schema.user).where(eq(schema.user.email, DEMO_USER.email));
    expect(users?.n).toBe(1);
    const [profile] = await db.select().from(guideProfile).where(eq(guideProfile.userId, DEMO_USER.id));
    expect(profile?.plan).toBe('demo');
    const tours = await db.select().from(tour).where(eq(tour.ownerId, DEMO_USER.id));
    expect(tours).toHaveLength(1);
    expect(tours[0]?.targetLangs).toEqual(['en', 'fr', 'de']);
    const [terms] = await db.select({ n: count() }).from(glossaryTerm).where(eq(glossaryTerm.tourId, DEMO_TOUR_ID));
    expect(terms?.n).toBe(first.glossaryTerms);
    const accounts = await db
      .select()
      .from(schema.account)
      .where(and(eq(schema.account.userId, DEMO_USER.id), eq(schema.account.providerId, 'credential')));
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.password).toBeTruthy();
    expect(accounts[0]?.password).not.toContain('local-only');
  });

  it('dos términos que solo difieren en tildes y mayúsculas chocan en el mismo tour', async () => {
    await seed(db, 'local-only');
    const insert = (term: string) =>
      db.insert(glossaryTerm).values({ id: newId(), tourId: DEMO_TOUR_ID, term, termNorm: normalizeTerm(term) });
    await insert('Pórtico Nuevo');
    await expect(insert('portico  nuevo')).rejects.toThrow();
  });

  it('dos sesiones activas no pueden compartir join_code; una terminada sí', async () => {
    await seed(db, 'local-only');
    const session = (state: 'scheduled' | 'live' | 'ended') => {
      const id = newId();
      return db.insert(broadcastSession).values({
        id,
        tourId: DEMO_TOUR_ID,
        ownerId: DEMO_USER.id,
        joinCode: 'ABCDEF',
        roomName: `rg_${id}`,
        state,
        targetLangs: ['en'],
        projectorKeyHash: 'x',
      });
    };
    await session('ended');
    await session('ended');
    await session('live');
    await expect(session('scheduled')).rejects.toThrow();
  });
});
