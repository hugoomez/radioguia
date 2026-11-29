// Resumen de sesión (GET /sessions/:id/summary): combina el WorkerSummary guardado, el feedback y la BD.
import { type SessionSummary, type WorkerSummary, WorkerSummarySchema } from '@radioguia/contracts';
import { feedback, tour } from '@radioguia/db';
import { desc, eq } from 'drizzle-orm';
import { getDb } from './db';
import type { SessionRow } from './sessions';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export async function buildSummary(s: SessionRow): Promise<SessionSummary> {
  const db = getDb();
  const [t] = await db.select({ title: tour.title }).from(tour).where(eq(tour.id, s.tourId));
  const parsed = WorkerSummarySchema.safeParse(s.summary);
  const w: WorkerSummary | null = parsed.success ? parsed.data : null;

  const fb = await db.select().from(feedback).where(eq(feedback.sessionId, s.id)).orderBy(desc(feedback.createdAt));
  const avg = fb.length ? Math.round((fb.reduce((a, f) => a + f.rating, 0) / fb.length) * 10) / 10 : null;

  const durationSec =
    w?.durationSec ??
    (s.startedAt ? Math.max(0, Math.round(((s.endedAt ?? new Date()).getTime() - s.startedAt.getTime()) / 1000)) : 0);

  return {
    sessionId: s.id,
    tourTitle: t?.title ?? '',
    state: s.state,
    startedAt: iso(s.startedAt),
    endedAt: iso(s.endedAt),
    durationSec,
    speakingSec: w?.speakingSec ?? 0,
    sourceListenersPeak: w?.sourceListenersPeak ?? 0,
    langs: w?.langs ?? {},
    costUsd: w?.costUsd ?? 0,
    feedback: {
      count: fb.length,
      avg,
      comments: fb
        .filter((f) => f.comment)
        .slice(0, 50)
        .map((f) => ({ lang: f.lang, rating: f.rating, comment: f.comment ?? '' })),
    },
  };
}
