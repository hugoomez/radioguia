// Límite de peticiones en memoria con ventana deslizante (plan A06). Por instancia: en serverless es aproximado,
// suficiente para frenar abusos simples en el concurso.
import { apiError } from './http';

export interface RateLimiter {
  /** Lanza 429 RATE_LIMITED si `key` ha superado el límite. */
  check(key: string, now?: number): void;
  reset(): void;
}

export function createRateLimiter(limit: number, windowMs = 60_000): RateLimiter {
  const hits = new Map<string, number[]>();
  let lastSweep = 0;
  return {
    check(key, now = Date.now()) {
      if (now - lastSweep > windowMs) {
        for (const [k, ts] of hits) if ((ts.at(-1) ?? 0) <= now - windowMs) hits.delete(k);
        lastSweep = now;
      }
      const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
      if (recent.length >= limit) {
        const retryAfterSec = Math.max(1, Math.ceil(((recent[0] ?? now) + windowMs - now) / 1000));
        hits.set(key, recent);
        throw apiError('RATE_LIMITED', 'Demasiadas peticiones; prueba en un momento', { retryAfterSec });
      }
      recent.push(now);
      hits.set(key, recent);
    },
    reset() {
      hits.clear();
    },
  };
}

/** IP del cliente: primera de `x-forwarded-for` (Vercel la pone), o `x-real-ip`. */
export function clientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]?.trim() || 'unknown';
  return request.headers.get('x-real-ip') ?? 'unknown';
}

export const tokenLimiter = createRateLimiter(10);
export const feedbackLimiter = createRateLimiter(3);
