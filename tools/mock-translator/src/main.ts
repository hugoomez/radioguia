// Arranque del mock-translator: `pnpm --filter @radioguia/mock-translator dev` (puerto 8787, como el worker real).
import { dispose } from '@livekit/rtc-node';
import { buildServer } from './server';
import { MockTranslatorSession } from './session';

const port = Number(process.env.PORT ?? 8787);
const secret = process.env.WORKER_SHARED_SECRET || 'dev-worker-secret-not-real';
if (!process.env.WORKER_SHARED_SECRET) {
  console.warn('[mock-translator] WORKER_SHARED_SECRET no definido: uso "dev-worker-secret-not-real" (solo local).');
}

const { app, sessions } = buildServer({
  secret,
  version: 'mock-translator',
  logger: true,
  createSession: (req) => new MockTranslatorSession(req, app.log),
});

const shutdown = async () => {
  await Promise.allSettled([...sessions.values()].map((s) => s.stop('admin')));
  await app.close();
  await dispose();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

await app.listen({ port, host: '0.0.0.0' });
