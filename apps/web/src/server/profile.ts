import type { Me, MeUpdate } from '@radioguia/contracts';
import { guideProfile, usageMonth } from '@radioguia/db';
import { and, eq } from 'drizzle-orm';
import { getDb } from './db';
import { currentMonth, quotaMinutes } from './quotas';
import type { GuideIdentity } from './session';

type ProfileRow = typeof guideProfile.$inferSelect;

/** Perfil del guía; lo crea (plan `guia`) si es su primer acceso. */
export async function ensureProfile(guide: GuideIdentity): Promise<ProfileRow> {
  const db = getDb();
  const [found] = await db.select().from(guideProfile).where(eq(guideProfile.userId, guide.userId));
  if (found) return found;
  await db
    .insert(guideProfile)
    .values({ userId: guide.userId, displayName: (guide.name || 'Guía').slice(0, 60) })
    .onConflictDoNothing();
  const [created] = await db.select().from(guideProfile).where(eq(guideProfile.userId, guide.userId));
  if (!created) throw new Error('No se pudo crear el perfil del guía');
  return created;
}

export async function monthUsage(userId: string, month = currentMonth()): Promise<number> {
  const [row] = await getDb()
    .select({ m: usageMonth.translationMinutes })
    .from(usageMonth)
    .where(and(eq(usageMonth.userId, userId), eq(usageMonth.month, month)));
  return Number(row?.m ?? 0);
}

export async function buildMe(guide: GuideIdentity, profile?: ProfileRow): Promise<Me> {
  const p = profile ?? (await ensureProfile(guide));
  const month = currentMonth();
  return {
    userId: guide.userId,
    email: guide.email,
    displayName: p.displayName,
    city: p.city,
    tipUrl: p.tipUrl,
    reviewUrl: p.reviewUrl,
    plan: p.plan,
    usage: {
      month,
      translationMinutes: Math.round((await monthUsage(guide.userId, month)) * 10) / 10,
      quotaMinutes: quotaMinutes(p.plan),
    },
  };
}

export async function updateProfile(guide: GuideIdentity, patch: MeUpdate): Promise<Me> {
  await ensureProfile(guide);
  const set: Partial<typeof guideProfile.$inferInsert> = {};
  if (patch.displayName !== undefined) set.displayName = patch.displayName;
  if (patch.city !== undefined) set.city = patch.city;
  if (patch.tipUrl !== undefined) set.tipUrl = patch.tipUrl;
  if (patch.reviewUrl !== undefined) set.reviewUrl = patch.reviewUrl;
  if (Object.keys(set).length > 0) {
    await getDb().update(guideProfile).set(set).where(eq(guideProfile.userId, guide.userId));
  }
  return buildMe(guide);
}
