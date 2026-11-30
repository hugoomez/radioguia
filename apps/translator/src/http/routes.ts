// API interna del worker (BRIEFING §6.3). Misma superficie y validaciones que tools/mock-translator.

import { SessionIdSchema, StartSessionRequestSchema } from '@radioguia/contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Tuning } from '../config';
import type { Metrics } from '../metrics/registry';
import type { SessionManager } from '../session/SessionManager';

export interface RouteDeps {
  manager: SessionManager;
  metrics: Metrics;
  version: string;
  startedAtMs: number;
  tuning?: Tuning;
}

export const StopSessionRequestSchema = z.object({ reason: z.enum(['guide_ended', 'admin', 'timeout']) });
const ParamsSchema = z.object({ sessionId: SessionIdSchema });

export const apiError = (code: string, message: string, details?: unknown) => ({
  error: details === undefined ? { code, message } : { code, message, details },
});

export function registerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { manager, metrics } = deps;

  r.get('/healthz', async () => ({
    ok: true as const,
    version: deps.version,
    sessions: manager.activeCount(),
    uptimeSec: Math.round((Date.now() - deps.startedAtMs) / 1000),
    ...(deps.tuning ? { tuning: deps.tuning } : {}),
  }));

  r.get('/metrics', async (_req, reply) => {
    reply.type(metrics.registry.contentType);
    return metrics.registry.metrics();
  });

  r.post(
    '/v1/sessions/:sessionId/start',
    { schema: { params: ParamsSchema, body: StartSessionRequestSchema } },
    async (req, reply) => {
      if (req.body.sessionId !== req.params.sessionId) {
        return reply.code(400).send(apiError('VALIDATION', 'sessionId no coincide con la ruta'));
      }
      if (manager.isClosing) {
        return reply.code(503).send(apiError('WORKER_UNAVAILABLE', 'El worker se está apagando'));
      }
      const { state, created } = manager.start(req.body);
      req.log.info(
        { sessionId: req.params.sessionId, created, targetLangs: req.body.targetLangs, engine: req.body.engine },
        created ? 'sesión creada' : 'start repetido (idempotente)',
      );
      return reply.code(202).send({ state });
    },
  );

  r.post(
    '/v1/sessions/:sessionId/stop',
    { schema: { params: ParamsSchema, body: StopSessionRequestSchema } },
    async (req, reply) => {
      if (!manager.stop(req.params.sessionId, req.body.reason)) {
        return reply.code(404).send(apiError('NOT_FOUND', 'Sesión desconocida'));
      }
      return reply.code(202).send({ state: 'ending' as const });
    },
  );

  r.get('/v1/sessions/:sessionId/stats', { schema: { params: ParamsSchema } }, async (req, reply) => {
    const session = manager.get(req.params.sessionId);
    if (!session) return reply.code(404).send(apiError('NOT_FOUND', 'Sesión desconocida'));
    return session.stats();
  });

  r.post('/v1/sessions/:sessionId/prewarm', { schema: { params: ParamsSchema } }, async (req, reply) => {
    const session = manager.get(req.params.sessionId);
    if (!session) return reply.code(404).send(apiError('NOT_FOUND', 'Sesión desconocida'));
    await session.prewarm();
    return reply.code(202).send({});
  });
}
