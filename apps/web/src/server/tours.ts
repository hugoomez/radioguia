// Tours y glosario (plan A03). Toda comprobación de dueño pasa por `getOwnedTour`.
import {
  type GlossaryTerm,
  GlossaryTermInputSchema,
  LIMITS,
  type Tour,
  type TourCreate,
  TourCreateSchema,
  type TourDetail,
  type TourUpdate,
} from '@radioguia/contracts';
import {
  broadcastSession,
  type DbOrTx,
  DEMO_TOUR,
  DEMO_TOUR_ID,
  glossaryTerm,
  newId,
  normalizeTerm,
  tour,
} from '@radioguia/db';
import { and, asc, count, eq, inArray, max, ne } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from './db';
import { apiError } from './http';
import { ensureProfile } from './profile';
import { PLAN_LIMITS } from './quotas';
import type { GuideIdentity } from './session';

type TourRow = typeof tour.$inferSelect;
type TermRow = typeof glossaryTerm.$inferSelect;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function toTour(row: TourRow, glossaryCount: number, lastSessionAt: Date | null): Tour {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    city: row.city,
    targetLangs: row.targetLangs,
    voices: row.voices,
    saveTranscript: row.saveTranscript,
    status: row.status,
    glossaryCount,
    lastSessionAt: iso(lastSessionAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toGlossaryTerm(row: TermRow): GlossaryTerm {
  return { id: row.id, term: row.term, kind: row.kind, translations: row.translations };
}

/** Número de términos y última sesión de cada tour. */
async function tourStats(db: DbOrTx, ids: string[]) {
  const glossary = new Map<string, number>();
  const sessions = new Map<string, Date | null>();
  if (ids.length === 0) return { glossary, sessions };
  const g = await db
    .select({ tourId: glossaryTerm.tourId, n: count() })
    .from(glossaryTerm)
    .where(inArray(glossaryTerm.tourId, ids))
    .groupBy(glossaryTerm.tourId);
  for (const r of g) glossary.set(r.tourId, r.n);
  const s = await db
    .select({ tourId: broadcastSession.tourId, last: max(broadcastSession.createdAt) })
    .from(broadcastSession)
    .where(inArray(broadcastSession.tourId, ids))
    .groupBy(broadcastSession.tourId);
  for (const r of s) sessions.set(r.tourId, r.last);
  return { glossary, sessions };
}

async function present(db: DbOrTx, row: TourRow): Promise<Tour> {
  const { glossary, sessions } = await tourStats(db, [row.id]);
  return toTour(row, glossary.get(row.id) ?? 0, sessions.get(row.id) ?? null);
}

/** Tour del guía: 404 si no existe (o está archivado), 403 si es de otro. */
export async function getOwnedTour(guide: GuideIdentity, tourId: string, db: DbOrTx = getDb()): Promise<TourRow> {
  const [row] = await db.select().from(tour).where(eq(tour.id, tourId));
  if (!row || row.status === 'archived') throw apiError('NOT_FOUND', 'Tour no encontrado');
  if (row.ownerId !== guide.userId) throw apiError('FORBIDDEN', 'Este tour no es tuyo');
  return row;
}

async function assertLangQuota(guide: GuideIdentity, langs: readonly string[]) {
  const { plan } = await ensureProfile(guide);
  const max = PLAN_LIMITS[plan].maxTargetLangs;
  if (langs.length > max) {
    throw apiError('QUOTA_EXCEEDED', `Tu plan permite ${max} idiomas por tour`, { plan, maxTargetLangs: max });
  }
}

export async function listTours(guide: GuideIdentity): Promise<Tour[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(tour)
    .where(and(eq(tour.ownerId, guide.userId), ne(tour.status, 'archived')))
    .orderBy(asc(tour.createdAt));
  const { glossary, sessions } = await tourStats(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((r) => toTour(r, glossary.get(r.id) ?? 0, sessions.get(r.id) ?? null));
}

export async function createTour(guide: GuideIdentity, input: z.output<typeof TourCreateSchema>): Promise<Tour> {
  await assertLangQuota(guide, input.targetLangs);
  const db = getDb();
  const [row] = await db
    .insert(tour)
    .values({
      id: newId(),
      ownerId: guide.userId,
      title: input.title,
      description: input.description,
      city: input.city,
      targetLangs: [...new Set(input.targetLangs)],
      voices: input.voices,
      saveTranscript: input.saveTranscript,
      status: 'draft',
    })
    .returning();
  if (!row) throw new Error('No se pudo crear el tour');
  return toTour(row, 0, null);
}

export async function getTourDetail(guide: GuideIdentity, tourId: string): Promise<TourDetail> {
  const db = getDb();
  const row = await getOwnedTour(guide, tourId, db);
  const terms = await listGlossary(db, tourId);
  return { ...(await present(db, row)), glossary: terms };
}

export async function updateTour(guide: GuideIdentity, tourId: string, patch: TourUpdate): Promise<Tour> {
  const db = getDb();
  await getOwnedTour(guide, tourId, db);
  if (patch.targetLangs) await assertLangQuota(guide, patch.targetLangs);
  const set: Partial<typeof tour.$inferInsert> = {};
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.city !== undefined) set.city = patch.city;
  if (patch.targetLangs !== undefined) set.targetLangs = [...new Set(patch.targetLangs)];
  if (patch.voices !== undefined) set.voices = patch.voices;
  if (patch.saveTranscript !== undefined) set.saveTranscript = patch.saveTranscript;
  if (patch.status !== undefined) set.status = patch.status;
  set.updatedAt = new Date();
  const [row] = await db.update(tour).set(set).where(eq(tour.id, tourId)).returning();
  if (!row) throw apiError('NOT_FOUND', 'Tour no encontrado');
  return present(db, row);
}

export async function archiveTour(guide: GuideIdentity, tourId: string): Promise<void> {
  await updateTour(guide, tourId, { status: 'archived' });
}

export async function listGlossary(db: DbOrTx, tourId: string): Promise<GlossaryTerm[]> {
  const rows = await db
    .select()
    .from(glossaryTerm)
    .where(eq(glossaryTerm.tourId, tourId))
    .orderBy(asc(glossaryTerm.position), asc(glossaryTerm.createdAt));
  return rows.map(toGlossaryTerm);
}

export const GlossaryPutSchema = z.object({ terms: z.array(GlossaryTermInputSchema) });

/** Valida límite y duplicados normalizados ("Cámara Santa" = "camara santa") → 400 VALIDATION. */
export function checkGlossary(terms: z.output<typeof GlossaryTermInputSchema>[]) {
  if (terms.length > LIMITS.maxGlossaryTerms) {
    throw apiError('VALIDATION', `Máximo ${LIMITS.maxGlossaryTerms} términos por tour`, {
      max: LIMITS.maxGlossaryTerms,
    });
  }
  const seen = new Map<string, string>();
  for (const t of terms) {
    const key = normalizeTerm(t.term);
    const prev = seen.get(key);
    if (prev !== undefined) {
      throw apiError('VALIDATION', `Término repetido: "${t.term}" y "${prev}"`, { term: t.term, duplicateOf: prev });
    }
    seen.set(key, t.term);
  }
}

async function replaceGlossary(db: DbOrTx, tourId: string, terms: z.output<typeof GlossaryTermInputSchema>[]) {
  await db.delete(glossaryTerm).where(eq(glossaryTerm.tourId, tourId));
  if (terms.length > 0) {
    await db.insert(glossaryTerm).values(
      terms.map((t, i) => ({
        id: newId(),
        tourId,
        term: t.term,
        termNorm: normalizeTerm(t.term),
        kind: t.kind,
        translations: t.translations,
        position: i,
      })),
    );
  }
  await db.update(tour).set({ updatedAt: new Date() }).where(eq(tour.id, tourId));
}

/** PUT glossary: reemplaza todo en una transacción. */
export async function putGlossary(
  guide: GuideIdentity,
  tourId: string,
  terms: z.output<typeof GlossaryTermInputSchema>[],
): Promise<GlossaryTerm[]> {
  checkGlossary(terms);
  return getDb().transaction(async (tx) => {
    await getOwnedTour(guide, tourId, tx);
    await replaceGlossary(tx, tourId, terms);
    return listGlossary(tx, tourId);
  });
}

/** Copia del tour de demostración de Oviedo (del seed; sin seed, solo los datos del tour, sin glosario). */
export async function cloneDemoTour(guide: GuideIdentity): Promise<Tour> {
  const db = getDb();
  const [demo] = await db.select().from(tour).where(eq(tour.id, DEMO_TOUR_ID));
  const terms = demo ? (await listGlossary(db, DEMO_TOUR_ID)).map(({ id: _id, ...t }) => t) : [];
  const base: TourCreate = demo
    ? { title: demo.title, description: demo.description, city: demo.city, targetLangs: demo.targetLangs }
    : { ...DEMO_TOUR };
  const input = TourCreateSchema.parse(base);
  await assertLangQuota(guide, input.targetLangs);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(tour)
      .values({
        id: newId(),
        ownerId: guide.userId,
        title: input.title,
        description: input.description,
        city: input.city,
        targetLangs: input.targetLangs,
        voices: demo?.voices ?? {},
        saveTranscript: false,
        status: 'ready',
      })
      .returning();
    if (!row) throw new Error('No se pudo clonar el tour de demostración');
    await replaceGlossary(tx, row.id, terms);
    return present(tx, row);
  });
}
