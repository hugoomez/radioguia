// `fetch` que despacha a los route handlers importados (sin servidor), con un tarro de cookies como el navegador.
// Lo usan los tests de HttpApiClient (A07).
import * as auth from '@/app/api/auth/[...all]/route';
import * as join from '@/app/api/v1/join/[code]/route';
import * as joinToken from '@/app/api/v1/join/[code]/token/route';
import * as me from '@/app/api/v1/me/route';
import * as end from '@/app/api/v1/sessions/[sessionId]/end/route';
import * as feedback from '@/app/api/v1/sessions/[sessionId]/feedback/route';
import * as projector from '@/app/api/v1/sessions/[sessionId]/projector-token/route';
import * as start from '@/app/api/v1/sessions/[sessionId]/start/route';
import * as summary from '@/app/api/v1/sessions/[sessionId]/summary/route';
import * as guideToken from '@/app/api/v1/sessions/[sessionId]/token/guide/route';
import * as glossary from '@/app/api/v1/tours/[tourId]/glossary/route';
import * as tour from '@/app/api/v1/tours/[tourId]/route';
import * as sessions from '@/app/api/v1/tours/[tourId]/sessions/route';
import * as cloneDemo from '@/app/api/v1/tours/clone-demo/route';
import * as tours from '@/app/api/v1/tours/route';
import { TEST_APP_URL } from './test-db';

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;
type Mod = Partial<Record<'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', unknown>>;

const ROUTES: [RegExp, string[], Mod][] = [
  [/^\/api\/auth\/.+$/, [], auth],
  [/^\/api\/v1\/me$/, [], me],
  [/^\/api\/v1\/tours$/, [], tours],
  [/^\/api\/v1\/tours\/clone-demo$/, [], cloneDemo],
  [/^\/api\/v1\/tours\/([^/]+)$/, ['tourId'], tour],
  [/^\/api\/v1\/tours\/([^/]+)\/glossary$/, ['tourId'], glossary],
  [/^\/api\/v1\/tours\/([^/]+)\/sessions$/, ['tourId'], sessions],
  [/^\/api\/v1\/sessions\/([^/]+)\/start$/, ['sessionId'], start],
  [/^\/api\/v1\/sessions\/([^/]+)\/end$/, ['sessionId'], end],
  [/^\/api\/v1\/sessions\/([^/]+)\/token\/guide$/, ['sessionId'], guideToken],
  [/^\/api\/v1\/sessions\/([^/]+)\/summary$/, ['sessionId'], summary],
  [/^\/api\/v1\/sessions\/([^/]+)\/projector-token$/, ['sessionId'], projector],
  [/^\/api\/v1\/sessions\/([^/]+)\/feedback$/, ['sessionId'], feedback],
  [/^\/api\/v1\/join\/([^/]+)$/, ['code'], join],
  [/^\/api\/v1\/join\/([^/]+)\/token$/, ['code'], joinToken],
];

export function createInProcessFetch(): typeof fetch {
  const jar = new Map<string, string>();
  const impl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const incoming = new Request(input instanceof Request ? input : new URL(String(input), TEST_APP_URL), init);
    const url = new URL(incoming.url);
    const headers = new Headers(incoming.headers);
    headers.set('origin', TEST_APP_URL);
    if (jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const body = ['GET', 'HEAD'].includes(incoming.method) ? undefined : await incoming.text();
    const request = new Request(url, { method: incoming.method, headers, body });

    for (const [re, names, mod] of ROUTES) {
      const m = url.pathname.match(re);
      if (!m) continue;
      const handler = mod[incoming.method as keyof Mod] as Handler | undefined;
      if (!handler) return new Response(null, { status: 405 });
      const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1] ?? '')]));
      const res = await handler(request, { params: Promise.resolve(params) });
      for (const c of res.headers.getSetCookie()) {
        const [pair, ...attrs] = c.split(';');
        const [k, ...v] = (pair ?? '').split('=');
        if (!k) continue;
        const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
        if (expired || v.join('=') === '') jar.delete(k.trim());
        else jar.set(k.trim(), v.join('='));
      }
      return res;
    }
    return new Response(null, { status: 404 });
  };
  return impl as typeof fetch;
}
