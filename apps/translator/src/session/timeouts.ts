// Tiempos de una sesión en directo (BRIEFING §8.9, §6.4; plan B §B11). Lógica pura, se evalúa en cada tick:
// - `guide_lost`: el guía, que ya había estado, no está o su micro no está publicado durante más de 3 s
//   (LAG.guideAlertAfterMs). Antes de que entre por primera vez no hay aviso (en la demo la sesión se crea antes).
// - `guide_timeout`: 10 min sin guía Y sin oyentes → la sesión termina (LIMITS.guideAbsenceTimeoutMin).
// - duración máxima: aviso a los (máx. − 10) min (230 de 240) y fin al llegar al máximo (lo hace TourSession).
import { LAG, LIMITS } from '@radioguia/contracts';

export const MAX_DURATION_WARN_BEFORE_MS = 10 * 60_000;

export interface TimeoutInput {
  guideConnected: boolean;
  micPublished: boolean;
  listeners: number;
  /** ms desde que empezó la sesión. */
  elapsedMs: number;
}

export interface TimeoutDecision {
  guideLost: boolean;
  /** Terminar ya con `guide_timeout`. */
  guideTimeout: boolean;
  /** Aviso de que la sesión está cerca del máximo (la consola lo muestra con `elapsedSec`). */
  nearMaxDuration: boolean;
}

export class SessionTimeouts {
  private guideMissingSince: number | null = null;
  private abandonedSince: number | null = null;
  private seenGuide = false;

  constructor(
    private readonly maxDurationMs: number,
    private readonly now: () => number = Date.now,
    private readonly guideAlertMs: number = LAG.guideAlertAfterMs,
    private readonly abandonMs: number = LIMITS.guideAbsenceTimeoutMin * 60_000,
  ) {}

  evaluate(i: TimeoutInput): TimeoutDecision {
    const now = this.now();
    const guideOk = i.guideConnected && i.micPublished;
    if (guideOk) {
      this.seenGuide = true;
      this.guideMissingSince = null;
    } else if (this.seenGuide) this.guideMissingSince ??= now;
    const abandoned = !i.guideConnected && i.listeners === 0;
    if (!abandoned) this.abandonedSince = null;
    else this.abandonedSince ??= now;
    return {
      guideLost: this.guideMissingSince !== null && now - this.guideMissingSince > this.guideAlertMs,
      guideTimeout: this.abandonedSince !== null && now - this.abandonedSince >= this.abandonMs,
      nearMaxDuration: this.maxDurationMs > 0 && i.elapsedMs >= this.maxDurationMs - MAX_DURATION_WARN_BEFORE_MS,
    };
  }
}
