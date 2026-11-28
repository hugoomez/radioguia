// API interna del worker (BRIEFING §6.3), idéntica a la del worker real, sobre un "falso pipeline de IA".
import { timingSafeEqual } from 'node:crypto';
import {
  SessionIdSchema,
  type StartSessionRequest,
  StartSessionRequestSchema,
  type StatusEvent,
} from '@radioguia/contracts';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { z } from 'zod';

export interface TranslatorSession {
  state: 'starting' | 'live' | 'ending' | 'ended';
  start(): Promise<void>;
  stop(reason: string): Promise<void>;
  prewarm(): Promise<void>;
  stats(): StatusEvent | null;
}

export interface ServerOptions {
  secret: string;
  version: string;
  createSession: (req: StartSessionRequest) => TranslatorSession;
  logger?: boolean;
}

const StopSchema = z.object({ reason: z.enum(['guide_ended', 'admin', 'timeout']) });

function authorized(req: FastifyRequest, secret: string): boolean {
  const header = req.headers.authorization ?? '';
  const expected = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(header);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export function buildServer(opts: ServerOptions): { app: FastifyInstance; sessions: Map<string, TranslatorSession> } {
  const app = Fastify({ logger: opts.logger ?? false });
  const sessions = new Map<string, TranslatorSession>();
  const startedAt = Date.now();
  const error = (code: string, message: string, details?: unknown) => ({ error: { code, message, details } });

  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/healthz') return;
    if (!authorized(req, opts.secret))
      return reply.code(401).send(error('UNAUTHORIZED', 'Falta o no es válido el Bearer'));
  });

  app.get('/healthz', async () => ({
    ok: true,
    version: opts.version,
    sessions: [...sessions.values()].filter((s) => s.state !== 'ended').length,
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
  }));

  app.get('/metrics', async (_req, reply) => {
    const live = [...sessions.values()].filter((s) => s.state === 'live').length;
    reply.type('text/plain; version=0.0.4');
    return [
      '# HELP rg_sessions Sesiones activas en el mock-translator',
      '# TYPE rg_sessions gauge',
      `rg_sessions ${live}`,
      '# HELP rg_mock 1 = este worker es el mock-translator',
      '# TYPE rg_mock gauge',
      'rg_mock 1',
      '',
    ].join('\n');
  });

  const idParam = (raw: unknown) => SessionIdSchema.safeParse((raw as { sessionId?: string }).sessionId);

  app.post('/v1/sessions/:sessionId/start', async (req, reply) => {
    const id = idParam(req.params);
    if (!id.success) return reply.code(400).send(error('VALIDATION', 'sessionId no válido'));
    const body = StartSessionRequestSchema.safeParse(req.body);
    if (!body.success)
      return reply.code(400).send(error('VALIDATION', 'StartSessionRequest no válido', z.flattenError(body.error)));
    if (body.data.sessionId !== id.data) return reply.code(400).send(error('VALIDATION', 'sessionId no coincide'));
    const existing = sessions.get(id.data);
    if (existing && existing.state !== 'ended')
      return reply.code(202).send({ state: existing.state === 'live' ? 'live' : 'starting' });
    const session = opts.createSession(body.data);
    sessions.set(id.data, session);
    session.start().catch((e: unknown) => app.log.error({ err: e, sessionId: id.data }, 'start falló'));
    return reply.code(202).send({ state: 'starting' });
  });

  app.post('/v1/sessions/:sessionId/stop', async (req, reply) => {
    const id = idParam(req.params);
    if (!id.success) return reply.code(400).send(error('VALIDATION', 'sessionId no válido'));
    const body = StopSchema.safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send(error('VALIDATION', 'reason no válido'));
    const session = sessions.get(id.data);
    if (!session) return reply.code(404).send(error('NOT_FOUND', 'Sesión desconocida'));
    void session.stop(body.data.reason);
    return reply.code(202).send({ state: 'ending' });
  });

  app.get('/v1/sessions/:sessionId/stats', async (req, reply) => {
    const id = idParam(req.params);
    const session = id.success ? sessions.get(id.data) : undefined;
    const stats = session?.stats();
    if (!stats) return reply.code(404).send(error('NOT_FOUND', 'Sesión desconocida o sin datos'));
    return stats;
  });

  app.post('/v1/sessions/:sessionId/prewarm', async (req, reply) => {
    const id = idParam(req.params);
    const session = id.success ? sessions.get(id.data) : undefined;
    if (session) await session.prewarm();
    return reply.code(202).send({});
  });

  return { app, sessions };
}
