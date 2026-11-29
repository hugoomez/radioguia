// pnpm demo:end -- [--code OVIEDO] [--api https://…]  (plan A17): termina la sesión activa con ese código.
import { DemoApi, demoEnv } from './demo/client';

const env = demoEnv();
const api = new DemoApi(env.api);
await api.login(env.email, env.password);
const info = await api.call<{ sessionId: string; state: string }>('GET', `/api/v1/join/${env.code}`);
if (info.status === 404) {
  console.log(`No hay ninguna sesión con el código ${env.code}.`);
  process.exit(0);
}
if (info.data.state === 'ended' || info.data.state === 'failed') {
  console.log(`La sesión ${info.data.sessionId} ya estaba terminada (${info.data.state}).`);
  process.exit(0);
}
await api.must('POST', `/api/v1/sessions/${info.data.sessionId}/end`);
console.log(`Sesión ${info.data.sessionId} (${env.code}) terminando: el worker manda el resumen y pasa a ended.`);
