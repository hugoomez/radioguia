// Crea una sesión en directo para la prueba de carga y escribe su código en stdout (CI y local sin demo:create).
// Uso: pnpm --filter @radioguia/loadtest exec tsx src/setup-session.ts --api http://localhost:3000 [--langs en,fr,de]
const argv = process.argv.slice(2);
const arg = (n: string, d: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? (argv[i + 1] ?? d) : d;
};
const api = arg('api', 'http://localhost:3000').replace(/\/$/, '');
const langs = arg('langs', 'en,fr,de').split(',');
const origin = new URL(api).origin;
let cookie = '';

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: { origin, cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  if (set.length) cookie = set.join('; ');
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<Record<string, unknown>>;
}

const email = `loadtest-${Date.now()}@radioguia.test`;
await call('POST', '/api/auth/sign-up/email', { email, password: 'contraseña-loadtest', name: 'Carga' });
const tour = await call('POST', '/api/v1/tours', { title: 'Prueba de carga', targetLangs: langs });
const s = await call('POST', `/api/v1/tours/${tour.id}/sessions`, {});
await call('POST', `/api/v1/sessions/${s.sessionId}/start`);
console.log(s.joinCode);
