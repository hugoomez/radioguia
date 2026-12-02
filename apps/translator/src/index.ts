/** Worker traductor (Fastify + rtc-node). Dueño: B (ver docs/plans/ownership.json). Arranque: src/main.ts. */
import type { StartSessionRequest } from '@radioguia/contracts';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config';
import { createEngines, type Engines } from './engines';
import { type CallbackClient, createHttpCallback } from './http/callback';
import { buildServer } from './http/server';
import { createLogger, type Logger } from './log';
import { createMetrics, type Metrics } from './metrics/registry';
import { DailyBudget } from './session/budget';
import { LiveKitIo } from './session/LiveKitIo';
import { SessionManager } from './session/SessionManager';
import { NOOP_IO, type SessionIo, TourSession } from './session/TourSession';

export const packageName = '@radioguia/translator' as const;

export type { Config } from './config';
export { ConfigError, loadConfig } from './config';
export { MockSttEngine, type MockSttFault } from './engines/mock/stt';
export { MockTtsEngine } from './engines/mock/tts';
export { SONIOX_TTS_SAMPLE_RATE, SonioxTtsEngine } from './engines/soniox/tts';
export { SessionManager } from './session/SessionManager';
export { canTransition, isTerminal, type SessionIo, type SessionState, TourSession } from './session/TourSession';

export interface WorkerOptions {
  config: Config;
  logger?: Logger;
  metrics?: Metrics;
  /** E/S de cada sesión. Por defecto, LiveKit + los motores que tocan según la configuración. */
  createIo?: (req: StartSessionRequest, log: Logger) => SessionIo;
  createCallback?: (req: StartSessionRequest, log: Logger) => CallbackClient;
  drainTimeoutMs?: number;
  /** Motores de cada sesión (pruebas: mock con fallos inyectados). Por defecto, según la configuración. */
  createEngines?: (req: StartSessionRequest) => Engines;
  /** Freno diario de gasto (por defecto, `AI_DAILY_BUDGET_USD`). */
  budget?: DailyBudget;
}

export interface Worker {
  app: FastifyInstance;
  manager: SessionManager;
  metrics: Metrics;
  logger: Logger;
  budget: DailyBudget;
}

export function createWorker(opts: WorkerOptions): Worker {
  const { config } = opts;
  const logger = opts.logger ?? createLogger(config);
  const metrics = opts.metrics ?? createMetrics();
  const createIo =
    opts.createIo ??
    ((req: StartSessionRequest, log: Logger): SessionIo => {
      try {
        const engines =
          opts.createEngines?.(req) ??
          createEngines(req, config, {
            onSttTokenLatency: (stream, ms) => metrics.sttTokenLatencyMs.observe({ stream }, ms),
          });
        return new LiveKitIo({
          req,
          log,
          metrics,
          engines,
          uplinkMs: config.uplinkMs,
          defaultVoice: config.defaultTtsVoice,
          segmenter: config.tuning.segmenter,
        });
      } catch (err) {
        // Sin motor disponible: la sesión pasa a `error` al arrancar (no un 500 en `start`).
        return { ...NOOP_IO, connect: () => Promise.reject(err) };
      }
    });
  const budget = opts.budget ?? new DailyBudget(config.aiDailyBudgetUsd);
  const manager = new SessionManager(
    (incoming, onStateChange, onRejoin) => {
      let req = incoming;
      // Freno global (§8.9): con el presupuesto del día agotado, las sesiones nuevas solo llevan subtítulos.
      if (budget.exhausted() && !req.limits.captionsOnly) {
        logger.error(
          { sessionId: req.sessionId, spentUsd: budget.spentTodayUsd(), limitUsd: budget.limitUsd },
          'AI_DAILY_BUDGET_USD agotado: la sesión arranca en captionsOnly',
        );
        metrics.engineErrorsTotal.inc({ engine: 'budget', code: 'daily_budget_exhausted' });
        req = { ...req, limits: { ...req.limits, captionsOnly: true } };
      }
      const session = new TourSession({
        req,
        log: logger,
        callback: opts.createCallback?.(req, logger) ?? createHttpCallback(req.callback, logger),
        io: createIo(req, logger),
        ...(opts.drainTimeoutMs !== undefined ? { drainTimeoutMs: opts.drainTimeoutMs } : {}),
        onStateChange,
        onRejoin,
      });
      budget.track(req.sessionId, { costUsd: () => session.summary().costUsd });
      return session;
    },
    logger,
    metrics,
  );
  const app = buildServer({
    secret: config.workerSecret,
    version: config.version,
    manager,
    metrics,
    logger,
    tuning: config.tuning,
  });
  return { app, manager, metrics, logger, budget };
}
