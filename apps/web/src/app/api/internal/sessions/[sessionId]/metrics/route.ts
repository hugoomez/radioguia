import { MetricsBatchSchema } from '@radioguia/contracts';
import { parseBody, route } from '@/server/http';
import { requireInternal, saveMetrics } from '@/server/internal';

type Ctx = { params: Promise<{ sessionId: string }> };

/** POST /api/internal/sessions/:sessionId/metrics (worker, cada 10 s) → 204. Bearer INTERNAL_CALLBACK_SECRET. */
export const POST = route(async (request: Request, { params }: Ctx) => {
  requireInternal(request);
  const { sessionId } = await params;
  await saveMetrics(sessionId, await parseBody(request, MetricsBatchSchema));
  return new Response(null, { status: 204 });
});
