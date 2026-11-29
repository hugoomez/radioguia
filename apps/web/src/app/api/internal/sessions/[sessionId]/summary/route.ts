import { WorkerSummarySchema } from '@radioguia/contracts';
import { parseBody, route } from '@/server/http';
import { requireInternal, saveSummary } from '@/server/internal';

type Ctx = { params: Promise<{ sessionId: string }> };

/** POST /api/internal/sessions/:sessionId/summary (worker, al terminar) → 204. La sesión pasa a `ended`. */
export const POST = route(async (request: Request, { params }: Ctx) => {
  requireInternal(request);
  const { sessionId } = await params;
  await saveSummary(sessionId, await parseBody(request, WorkerSummarySchema));
  return new Response(null, { status: 204 });
});
