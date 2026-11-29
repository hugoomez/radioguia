// Arranca una sesión en un worker local sin la web (plan B §2): crea la sala con RoomServiceClient, acuña el token
// del traductor y llama a /v1/sessions/:id/start. Luego: `pnpm fake-guide -- --session <id>`.
// Uso: pnpm --filter @radioguia/translator dev:start -- [--session <id>] [--langs en,fr,de] [--worker http://localhost:8787]
//      [--server-url ws://host.docker.internal:7880]   (URL de LiveKit vista DESDE el worker, p. ej. dentro de Docker)
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import {
  IDENTITY,
  roomName,
  type StartSessionRequest,
  StartSessionRequestSchema,
  TargetLangSchema,
} from '@radioguia/contracts';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { z } from 'zod';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    session: { type: 'string' },
    langs: { type: 'string', default: 'en,fr,de' },
    worker: { type: 'string', default: process.env.WORKER_URL ?? 'http://localhost:8787' },
    callback: { type: 'string', default: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000' },
    engine: { type: 'string', default: 'mock' },
    demo: { type: 'boolean', default: true },
    'server-url': { type: 'string' },
    /** Solo imprime el StartSessionRequest (JSON) en vez de llamar al worker: para mandarlo desde otro sitio. */
    print: { type: 'boolean', default: false },
  },
});

const livekitUrl = process.env.LIVEKIT_URL ?? 'ws://localhost:7880';
const key = process.env.LIVEKIT_API_KEY ?? 'devkey';
const secret = process.env.LIVEKIT_API_SECRET ?? 'secret';
const workerSecret = process.env.WORKER_SHARED_SECRET || 'dev-worker-secret-not-real';
const sessionId =
  values.session ??
  randomBytes(8)
    .toString('hex')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 12);
const room = roomName(sessionId);
const targetLangs = z
  .array(TargetLangSchema)
  .min(1)
  .parse(values.langs.split(',').map((s) => s.trim()));

const http = livekitUrl.replace(/^ws/, 'http');
await new RoomServiceClient(http, key, secret).createRoom({ name: room, emptyTimeout: 600 });

const at = new AccessToken(key, secret, {
  identity: IDENTITY.translator,
  ttl: '6h',
  attributes: { role: 'translator' },
});
at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true });

const req: StartSessionRequest = StartSessionRequestSchema.parse({
  sessionId,
  roomName: room,
  livekit: { serverUrl: values['server-url'] ?? livekitUrl, token: await at.toJwt() },
  sourceLang: 'es',
  targetLangs,
  glossary: [],
  tourContext: { title: 'Catedral de Oviedo', description: 'Prueba local', city: 'Oviedo' },
  voices: {},
  engine: values.engine,
  ttsProvider: values.engine === 'mock' ? 'mock' : 'soniox',
  limits: { maxDurationMin: 60, lazyTts: false, captionsOnly: false },
  isDemo: values.demo,
  callback: { baseUrl: values.callback, token: process.env.INTERNAL_CALLBACK_SECRET || 'dev-callback' },
});

if (values.print) {
  process.stdout.write(`${JSON.stringify(req)}
`);
  process.exit(0);
}
const res = await fetch(`${values.worker.replace(/\/$/, '')}/v1/sessions/${sessionId}/start`, {
  method: 'POST',
  headers: { authorization: `Bearer ${workerSecret}`, 'content-type': 'application/json' },
  body: JSON.stringify(req),
});
console.log(`[dev-start] ${res.status} ${await res.text()}`);
console.log(`[dev-start] sesión ${sessionId} en ${room} (${targetLangs.join(', ')})`);
console.log(`[dev-start] guía falso:  pnpm fake-guide -- --session ${sessionId}`);
console.log(
  `[dev-start] parar:       curl -XPOST -H "authorization: Bearer <secreto>" -H "content-type: application/json" \\`,
);
console.log(`              -d '{"reason":"admin"}' ${values.worker}/v1/sessions/${sessionId}/stop`);
