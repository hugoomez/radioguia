// pnpm demo:health -- [--code OVIEDO] [--api https://…] [--worker https://…]  (plan A17, BRIEFING §10.4 T−30)
// Comprueba por red todo lo que se puede antes de la demo. Sale con 1 si algo crítico falla.
import { DemoApi, demoEnv, ko, ok } from './demo/client';

const env = demoEnv();
const argv = process.argv.slice(2);
const wi = argv.indexOf('--worker');
const worker = (wi >= 0 ? argv[wi + 1] : (process.env.WORKER_URL ?? 'http://localhost:8787'))?.replace(/\/$/, '') ?? '';
const livekit = (process.env.NEXT_PUBLIC_LIVEKIT_URL ?? process.env.LIVEKIT_URL ?? 'ws://localhost:7880').replace(
  /^ws/,
  'http',
);
let failed = false;
const fail = (m: string) => {
  failed = true;
  ko(m);
};
const timed = async <T>(f: () => Promise<T>) => {
  const t = Date.now();
  const r = await f();
  return { r, ms: Date.now() - t };
};

// Web
try {
  const { r, ms } = await timed(() => fetch(`${env.api}/api/v1/health`, { signal: AbortSignal.timeout(8000) }));
  const h = (await r.json()) as { ok: boolean; version: string; mock: boolean };
  if (!h.ok) fail('Web: /api/v1/health sin ok');
  else if (h.mock) fail(`Web en modo simulado (NEXT_PUBLIC_MOCK_API=1) · ${h.version}`);
  else ok(`Web ${h.version} (${ms} ms)`);
} catch (e) {
  fail(`Web inaccesible: ${(e as Error).message}`);
}

// Worker
try {
  const { r, ms } = await timed(() => fetch(`${worker}/healthz`, { signal: AbortSignal.timeout(8000) }));
  const h = (await r.json()) as { version: string; sessions: number; uptimeSec: number };
  ok(`Worker ${h.version} · ${h.sessions} sesiones · arriba ${Math.round(h.uptimeSec / 60)} min (${ms} ms)`);
  if (h.version === 'mock-translator') console.log('   ⚠️  es el mock-translator, no el worker real');
} catch (e) {
  fail(`Worker inaccesible en ${worker}: ${(e as Error).message}`);
}

// LiveKit (el servidor responde "OK" en / por HTTP)
try {
  const { r, ms } = await timed(() => fetch(livekit, { signal: AbortSignal.timeout(8000) }));
  if (r.ok) ok(`LiveKit ${new URL(livekit).host} (${ms} ms)`);
  else fail(`LiveKit responde ${r.status}`);
} catch (e) {
  fail(`LiveKit inaccesible en ${livekit}: ${(e as Error).message}`);
}

// BD + sesión de demo (GET /join pasa por la BD)
const api = new DemoApi(env.api);
try {
  await api.login(env.email, env.password);
  ok(`Login del usuario demo (${env.email}) → la BD responde`);
} catch (e) {
  fail(`Login del usuario demo: ${(e as Error).message}`);
}
const info = await api.call<{ sessionId: string; state: string; langs: string[]; tour: { title: string } }>(
  'GET',
  `/api/v1/join/${env.code}`,
);
if (info.status !== 200) fail(`No hay sesión con el código ${env.code} (pnpm demo:create -- --code ${env.code})`);
else {
  const s = info.data;
  const msg = `Sesión ${env.code} · ${s.state} · ${s.langs.join(', ')} · «${s.tour.title}»`;
  if (['scheduled', 'starting', 'live', 'paused'].includes(s.state)) ok(msg);
  else fail(msg);
  const qr = await fetch(`${env.api}/api/v1/sessions/${s.sessionId}/qr.svg`).catch(() => null);
  if (qr?.ok) ok('QR del enlace de oyentes');
  else fail('QR no disponible');
  const sum = await api.call('GET', `/api/v1/sessions/${s.sessionId}/summary`);
  if (sum.status === 200) ok('Resumen accesible para el guía');
  else fail(`Resumen → ${sum.status}`);
}

console.log(failed ? '\nHay problemas: revisa lo marcado con ❌.' : '\nTodo listo para la demo.');
process.exit(failed ? 1 : 0);
