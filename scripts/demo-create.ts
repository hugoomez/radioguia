// pnpm demo:create -- --code OVIEDO [--api https://…]  (plan A17)
// Entra como el usuario demo, crea la sesión de demo (isDemo + código fijo; si ya había una activa con ese código,
// la API la termina), la API la precalienta al arrancarla (prewarm tras /start) e imprime los enlaces y el QR en la terminal.
import QRCode from 'qrcode';
import { DemoApi, demoEnv } from './demo/client';

const env = demoEnv();
const api = new DemoApi(env.api);
const t0 = Date.now();
await api.login(env.email, env.password);

const { tours } = await api.must<{ tours: { id: string; title: string }[] }>('GET', '/api/v1/tours');
const tour = tours.find((t) => t.id === 'tourdemo0001') ?? tours.find((t) => /oviedo/i.test(t.title)) ?? tours[0];
if (!tour) {
  console.error('El usuario demo no tiene tours: ejecuta `pnpm db:seed` contra esta base de datos.');
  process.exit(1);
}

const s = await api.must<{
  sessionId: string;
  joinCode: string;
  joinUrl: string;
  projectorUrl: string;
  qrSvgUrl: string;
}>('POST', `/api/v1/tours/${tour.id}/sessions`, { isDemo: true, customJoinCode: env.code });

console.log(`\nSesión de demo lista en ${((Date.now() - t0) / 1000).toFixed(1)} s · tour «${tour.title}»\n`);
console.log(`  Código:     ${s.joinCode}`);
console.log(`  Oyentes:    ${s.joinUrl}`);
console.log(`  Proyector:  ${s.projectorUrl}`);
console.log(`  Consola:    ${env.api}/app/directo/${s.sessionId}`);
console.log(`  QR (SVG):   ${s.qrSvgUrl}\n`);
console.log(await QRCode.toString(s.joinUrl, { type: 'terminal', small: true, errorCorrectionLevel: 'M' }));
console.log('El enlace del proyector lleva su clave: no lo compartas. Para terminar: pnpm demo:end');
