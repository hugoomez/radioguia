// Arranque del worker: `pnpm --filter @radioguia/translator dev` (puerto 8787).
// SIGTERM/SIGINT: deja de aceptar sesiones, las termina (vacía colas ≤ 4 s y envía resúmenes) y libera rtc-node.
import { dispose } from '@livekit/rtc-node';
import { ConfigError, DEV_WORKER_SECRET, loadConfig } from './config';
import { createWorker } from './index';
import { createLogger } from './log';
import { createMetrics } from './metrics/registry';

const SHUTDOWN_HARD_LIMIT_MS = 15_000;

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ConfigError) {
    console.error(`[translator] ${err.message}`);
    process.exit(1);
  }
  throw err;
}

const logger = createLogger(config);
if (config.devSecret) {
  logger.warn(`WORKER_SHARED_SECRET no definido: uso "${DEV_WORKER_SECRET}" (solo local)`);
}
logger.info(
  { sttEngine: config.sttEngine, ttsProvider: config.ttsProvider, sonioxKey: Boolean(config.soniox.apiKey) },
  'configuración cargada',
);

const { app, manager } = createWorker({ config, logger, metrics: createMetrics({ defaultMetrics: true }) });

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal, sessions: manager.activeCount() }, 'apagado ordenado');
  const hard = setTimeout(() => {
    logger.error('apagado forzado: se agotó el plazo');
    process.exit(1);
  }, SHUTDOWN_HARD_LIMIT_MS);
  hard.unref();
  try {
    await manager.shutdown('admin');
    await app.close();
    await dispose();
  } catch (err) {
    logger.error({ err }, 'error durante el apagado');
  }
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: config.port, host: config.host });
