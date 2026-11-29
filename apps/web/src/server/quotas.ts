// Cuotas por plan (BRIEFING §7). Un minuto-idioma = un minuto en directo por idioma destino con TTS activo.
import type { Plan } from '@radioguia/contracts';

export interface PlanLimits {
  /** Minutos-idioma de traducción al mes (Infinity = sin límite). */
  translationMinutes: number;
  /** Idiomas destino por tour. */
  maxTargetLangs: number;
  /** Oyentes por sesión. */
  maxListeners: number;
  /** Puede elegir su código (p. ej. OVIEDO). */
  customJoinCode: boolean;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: { translationMinutes: 0, maxTargetLangs: 5, maxListeners: 15, customJoinCode: false },
  guia: { translationMinutes: 300, maxTargetLangs: 3, maxListeners: 145, customJoinCode: false },
  empresa: { translationMinutes: 1200, maxTargetLangs: 5, maxListeners: 145, customJoinCode: false },
  evento: { translationMinutes: Number.POSITIVE_INFINITY, maxTargetLangs: 5, maxListeners: 145, customJoinCode: false },
  demo: { translationMinutes: Number.POSITIVE_INFINITY, maxTargetLangs: 4, maxListeners: 145, customJoinCode: true },
};

/** `quotaMinutes` de `Me.usage` (JSON no admite Infinity: se usa un número grande). */
export const UNLIMITED_MINUTES = 999_999;
export function quotaMinutes(plan: Plan): number {
  const m = PLAN_LIMITS[plan].translationMinutes;
  return Number.isFinite(m) ? m : UNLIMITED_MINUTES;
}

/** ¿Se ha agotado la cuota de traducción? → la sesión arranca en `captionsOnly`. */
export function isQuotaExhausted(plan: Plan, usedMinutes: number): boolean {
  return usedMinutes >= PLAN_LIMITS[plan].translationMinutes;
}

/** Mes actual `YYYY-MM` en UTC. */
export function currentMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}
