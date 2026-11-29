// GET /api/v1/replay/:file → fichero de fixtures/demo-replay/ (línea de tiempo y WAV del replay, plan A11).
// Solo nombres de una lista cerrada; se incluyen en el despliegue con `outputFileTracingIncludes` (next.config.ts).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { apiError, route } from '@/server/http';

type Ctx = { params: Promise<{ file: string }> };

const ALLOWED = /^(timeline\.json|(es|en|fr|de|it|pt)\.wav)$/;
const TYPES: Record<string, string> = { '.json': 'application/json', '.wav': 'audio/wav' };

/** fixtures/demo-replay desde apps/web (dev, `next start` y Vercel con la raíz del monorepo como tracing root). */
const replayDir = () =>
  process.env.RG_REPLAY_DIR ??
  path.join(/*turbopackIgnore: true*/ process.cwd(), '..', '..', 'fixtures', 'demo-replay');

export const GET = route(async (_request: Request, { params }: Ctx) => {
  const { file } = await params;
  if (!ALLOWED.test(file)) throw apiError('NOT_FOUND', 'Fichero de replay desconocido');
  let data: Buffer;
  try {
    // turbopackIgnore: la carpeta la incluye outputFileTracingIncludes; sin esto se trazaría todo el proyecto.
    data = await readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ replayDir(), file));
  } catch {
    throw apiError('NOT_FOUND', 'Replay aún no grabado');
  }
  return new Response(new Uint8Array(data), {
    headers: {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'content-length': String(data.byteLength),
      'cache-control': 'public, max-age=3600',
    },
  });
});
