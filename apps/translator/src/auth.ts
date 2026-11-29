// Autenticación web → worker: `Authorization: Bearer ${WORKER_SHARED_SECRET}` en todo salvo /healthz (BRIEFING §6.3).
import { createHash, timingSafeEqual } from 'node:crypto';

const PUBLIC_PATHS = new Set(['/healthz']);

export function isPublicPath(url: string): boolean {
  const path = url.split('?')[0] ?? url;
  return PUBLIC_PATHS.has(path);
}

/** Compara en tiempo constante (sobre los hashes, para no filtrar la longitud del secreto). */
export function isAuthorized(header: string | undefined, secret: string): boolean {
  if (!header?.startsWith('Bearer ')) return false;
  const got = createHash('sha256').update(header.slice('Bearer '.length)).digest();
  const expected = createHash('sha256').update(secret).digest();
  return timingSafeEqual(got, expected);
}
