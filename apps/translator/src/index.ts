/** Worker traductor (Fastify + rtc-node). Dueño: B (ver docs/plans/ownership.json). Arranque: src/main.ts. */
import type { StartSessionRequest } from '@radioguia/contracts';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config';
import { type CallbackClient, createHttpCallback } from './http/callback';
import { buildServer } from './http/server';
import { createLogger, type Logger } from './log';
import { createMetrics, type Metrics } from './metrics/registry';
import { SessionManager } from './session/SessionManager';
import { type SessionIo, TourSession } from './session/TourSession';

export const packageName = '@radioguia/translator' as const;

export type { Config } from './config';
export { ConfigError, loadConfig } from './config';
export { SessionManager } from './session/SessionManager';
export { canTransition, isTerminal, type SessionIo, type SessionState, TourSession } from './session/TourSession';

export interface WorkerOptions {
  config: Config;
  logger?: Logger;
  metrics?: Metrics;
  /** E/S de cada sesión (LiveKit + motores, B02). Por defecto, sin E/S. */
  createIo?: (req: StartSessionRequest, log: Logger) => SessionIo;
  createCallback?: (req: StartSessionRequest, log: Logger) => CallbackClient;
  drainTimeoutMs?: number;
}

export interface Worker {
  app: FastifyInstance;
  manager: SessionManager;
  metrics: Metrics;
  logger: Logger;
}

export function createWorker(opts: WorkerOptions): Worker {
  const { config } = opts;
  const logger = opts.logger ?? createLogger(config);
  const metrics = opts.metrics ?? createMetrics();
  const manager = new SessionManager(
    (req, onStateChange) =>
      new TourSession({
        req,
        log: logger,
        callback: opts.createCallback?.(req, logger) ?? createHttpCallback(req.callback, logger),
        ...(opts.createIo ? { io: opts.createIo(req, logger) } : {}),
        ...(opts.drainTimeoutMs !== undefined ? { drainTimeoutMs: opts.drainTimeoutMs } : {}),
        onStateChange,
      }),
    logger,
    metrics,
  );
  const app = buildServer({ secret: config.workerSecret, version: config.version, manager, metrics, logger });
  return { app, manager, metrics, logger };
}
