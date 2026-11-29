// Qué hacer con cada error de un flujo de Soniox STT (BRIEFING §8.7):
//   408 idle timeout            → reabrir y seguir (no debería pasar: hay keepalive)
//   413 duración máxima         → reabrir (la rotación preventiva de los 235 min debería evitarlo)
//   429 límite de concurrencia  → engine_error; si es un destino, ese idioma pasa a `degraded`
//   402 saldo agotado           → todos los idiomas a `degraded`, alert engine_error; no se reintenta
//   5xx / caída de la conexión  → reintento con espera 0,5, 1, 2, 4 s; si sigue cayendo, `degraded` y
//                                  sondeo cada 30 s. Si cae el flujo `es`, solo se pierden los subtítulos en español.
//   401 / 403 / 400             → no tiene arreglo reintentando: `degraded`
import type { EngineError } from '../types';

export const STT_RETRY_BACKOFF_MS = [500, 1000, 2000, 4000] as const;
export const STT_SLOW_RETRY_MS = 30_000;

export type SttErrorAction =
  /** Reabrir ya. */
  | { kind: 'reopen' }
  /** Reabrir tras `delayMs`; `degrade` si ya se agotaron los reintentos rápidos. */
  | { kind: 'retry'; delayMs: number; degrade: boolean }
  /** Este flujo queda fuera (sin reintentos). */
  | { kind: 'degrade' }
  /** Toda la sesión sin IA (saldo agotado). */
  | { kind: 'degrade-all' };

/** `attempt` = fallos seguidos de este flujo (1 = el primero). */
export function sttErrorPolicy(e: EngineError, attempt: number): SttErrorAction {
  const code = Number(e.code);
  if (code === 402) return { kind: 'degrade-all' };
  if (code === 408 || code === 413) return attempt <= 1 ? { kind: 'reopen' } : backoff(attempt);
  if (code === 429) return { kind: 'degrade' };
  if (code === 400 || code === 401 || code === 403) return { kind: 'degrade' };
  // 500, 503, `closed`, `ws_error` y cualquier otro reintentable.
  if (e.retryable || code >= 500 || Number.isNaN(code)) return backoff(attempt);
  return { kind: 'degrade' };
}

function backoff(attempt: number): SttErrorAction {
  const i = attempt - 1;
  if (i < STT_RETRY_BACKOFF_MS.length)
    return { kind: 'retry', delayMs: STT_RETRY_BACKOFF_MS[i] ?? 4000, degrade: false };
  return { kind: 'retry', delayMs: STT_SLOW_RETRY_MS, degrade: true };
}
