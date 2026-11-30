// Construcción del servidor Fastify: validación con Zod, Bearer obligatorio salvo /healthz y errores con ApiErrorSchema.

import Fastify, { type FastifyInstance, LogController } from 'fastify';
import { hasZodFastifySchemaValidationErrors, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { isAuthorized, isPublicPath } from '../auth';
import type { Tuning } from '../config';
import type { Logger } from '../log';
import type { Metrics } from '../metrics/registry';
import type { SessionManager } from '../session/SessionManager';
import { apiError, registerRoutes } from './routes';

export interface ServerDeps {
  secret: string;
  version: string;
  manager: SessionManager;
  metrics: Metrics;
  logger?: Logger;
  /** Ajuste efectivo (B15), visible en /healthz para que el banco de retraso lo apunte en el informe. */
  tuning?: Tuning;
}

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({
    ...(deps.logger ? { loggerInstance: deps.logger } : { logger: false }),
    bodyLimit: 256 * 1024,
    logController: new LogController({
      disableRequestLogging: (req) => isPublicPath(req.url) || req.url === '/metrics',
    }),
  }) as unknown as FastifyInstance;
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onRequest', async (req, reply) => {
    if (isPublicPath(req.url)) return;
    if (!isAuthorized(req.headers.authorization, deps.secret)) {
      return reply.code(401).send(apiError('UNAUTHORIZED', 'Falta o no es válido el Bearer'));
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send(
        apiError(
          'VALIDATION',
          `${err.validationContext ?? 'petición'} no válido`,
          err.validation.map((v) => ({ path: v.instancePath, message: v.message })),
        ),
      );
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send(apiError('VALIDATION', (err as Error).message));
    }
    req.log.error({ err }, 'error no controlado');
    return reply.code(500).send(apiError('INTERNAL', 'Error interno del worker'));
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send(apiError('NOT_FOUND', 'Ruta desconocida')));

  registerRoutes(app, {
    manager: deps.manager,
    metrics: deps.metrics,
    version: deps.version,
    startedAtMs: Date.now(),
    ...(deps.tuning ? { tuning: deps.tuning } : {}),
  });
  return app;
}
