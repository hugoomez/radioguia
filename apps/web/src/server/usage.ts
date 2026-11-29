// Consumo mensual (usage_month) en minutos-idioma (BRIEFING §7): un minuto de sesión en directo por idioma destino
// con TTS activo. Se suma al recibir el WorkerSummary.
import type { WorkerSummary } from '@radioguia/contracts';
import { type DbOrTx, usageMonth } from '@radioguia/db';
import { sql } from 'drizzle-orm';
import { currentMonth } from './quotas';

/** Minutos-idioma de una sesión: la duración cuenta por cada idioma que llegó a sintetizar voz (ttsSeconds > 0). */
export function languageMinutes(summary: Pick<WorkerSummary, 'durationSec' | 'langs'>): number {
  const activeLangs = Object.values(summary.langs).filter((l) => l && l.ttsSeconds > 0).length;
  return Math.round((summary.durationSec / 60) * activeLangs * 100) / 100;
}

export async function addUsage(db: DbOrTx, userId: string, minutes: number, month = currentMonth()): Promise<void> {
  if (minutes <= 0) return;
  await db
    .insert(usageMonth)
    .values({ userId, month, translationMinutes: minutes })
    .onConflictDoUpdate({
      target: [usageMonth.userId, usageMonth.month],
      set: { translationMinutes: sql`${usageMonth.translationMinutes} + ${minutes}` },
    });
}
