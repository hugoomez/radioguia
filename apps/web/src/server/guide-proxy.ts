// Protección de /app/** (plan A02). Next 16 solo carga `src/proxy.ts` cuando la app está en `src/app`, y esa ruta
// aún no tiene dueño en ownership.json (BLOCKERS A02). Cuando lo tenga, `src/proxy.ts` será:
//   export { guideProxy as proxy, guideProxyConfig as config } from './server/guide-proxy';
// Solo mira si existe la cookie de sesión (rápido, sin BD); la comprobación real la hace cada endpoint con
// `requireGuide`, y la pantalla con `getApiClient().me()`.
import { getSessionCookie } from 'better-auth/cookies';
import { NextResponse } from 'next/server';

export const GUIDE_AREA = /^\/app(\/|$)/;
export const SIGN_IN_PATH = '/entrar';

export function guideProxy(request: Request): Response {
  const url = new URL(request.url);
  if (!GUIDE_AREA.test(url.pathname)) return NextResponse.next();
  if (getSessionCookie(request)) return NextResponse.next();
  const target = new URL(SIGN_IN_PATH, url);
  target.searchParams.set('next', `${url.pathname}${url.search}`);
  return NextResponse.redirect(target);
}

export const guideProxyConfig = { matcher: ['/app', '/app/:path*'] };
