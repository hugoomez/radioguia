/**
 * Seed (BRIEFING §7): usuario demo@radioguia.test (plan demo) y el tour "Visita a la Catedral de Oviedo" con el
 * glosario de fixtures/glossary/oviedo.json. Idempotente: se puede ejecutar las veces que haga falta.
 * Mismos identificadores que el modo simulado (apps/web/src/lib/mock-data.ts).
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GlossaryTermInputSchema } from '@radioguia/contracts';
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from './client';
import { newId } from './ids';
import { normalizeTerm } from './normalize';
import { account, glossaryTerm, guideProfile, tour, user } from './schema';

export const DEMO_USER = {
  id: 'u1demo000000',
  email: 'demo@radioguia.test',
  name: 'Lucía',
  city: 'Oviedo',
} as const;

export const DEMO_TOUR_ID = 'tourdemo0001';
export const DEMO_TOUR = {
  title: 'Visita a la Catedral de Oviedo',
  description:
    'Recorrido por la Catedral de San Salvador, la Cámara Santa y el prerrománico asturiano, al final del Camino Primitivo.',
  city: 'Oviedo',
  targetLangs: ['en', 'fr', 'de'] as ('en' | 'fr' | 'de')[],
};

const GLOSSARY_FILE = fileURLToPath(new URL('../../../fixtures/glossary/oviedo.json', import.meta.url));
const GlossaryFileSchema = z.object({ terms: z.array(GlossaryTermInputSchema) });

export async function loadDemoGlossary() {
  return GlossaryFileSchema.parse(JSON.parse(await readFile(GLOSSARY_FILE, 'utf8'))).terms;
}

export interface SeedResult {
  userId: string;
  tourId: string;
  glossaryTerms: number;
}

export async function seed(db: Db, demoPassword: string): Promise<SeedResult> {
  if (!demoPassword) throw new Error('SEED_DEMO_PASSWORD vacío: el seed necesita la contraseña del usuario demo.');
  const glossary = await loadDemoGlossary();
  const passwordHash = await hashPassword(demoPassword);

  await db.transaction(async (tx) => {
    await tx
      .insert(user)
      .values({ id: DEMO_USER.id, email: DEMO_USER.email, name: DEMO_USER.name, emailVerified: true })
      .onConflictDoUpdate({ target: user.id, set: { email: DEMO_USER.email, name: DEMO_USER.name } });

    // Cuenta de email+contraseña de Better Auth (providerId 'credential', accountId = userId).
    const existing = await tx
      .select({ id: account.id })
      .from(account)
      .where(and(eq(account.userId, DEMO_USER.id), eq(account.providerId, 'credential')));
    if (existing[0]) {
      await tx.update(account).set({ password: passwordHash }).where(eq(account.id, existing[0].id));
    } else {
      await tx.insert(account).values({
        id: newId(),
        accountId: DEMO_USER.id,
        providerId: 'credential',
        userId: DEMO_USER.id,
        password: passwordHash,
      });
    }

    await tx
      .insert(guideProfile)
      .values({ userId: DEMO_USER.id, displayName: DEMO_USER.name, city: DEMO_USER.city, plan: 'demo' })
      .onConflictDoUpdate({ target: guideProfile.userId, set: { plan: 'demo' } });

    const tourValues = {
      ownerId: DEMO_USER.id,
      title: DEMO_TOUR.title,
      description: DEMO_TOUR.description,
      city: DEMO_TOUR.city,
      targetLangs: DEMO_TOUR.targetLangs,
      status: 'ready' as const,
    };
    await tx
      .insert(tour)
      .values({ id: DEMO_TOUR_ID, ...tourValues })
      .onConflictDoUpdate({ target: tour.id, set: tourValues });

    await tx.delete(glossaryTerm).where(eq(glossaryTerm.tourId, DEMO_TOUR_ID));
    if (glossary.length > 0) {
      await tx.insert(glossaryTerm).values(
        glossary.map((t, i) => ({
          id: newId(),
          tourId: DEMO_TOUR_ID,
          term: t.term,
          termNorm: normalizeTerm(t.term),
          kind: t.kind,
          translations: t.translations,
          position: i,
        })),
      );
    }
  });

  return { userId: DEMO_USER.id, tourId: DEMO_TOUR_ID, glossaryTerms: glossary.length };
}
