import { SessionSummarySchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { getOwnedSession } from '@/server/sessions';
import { buildSummary } from '@/server/summary';

type Ctx = { params: Promise<{ sessionId: string }> };

/** GET /api/v1/sessions/:sessionId/summary → SessionSummary. */
export const GET = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { sessionId } = await params;
  return json(await buildSummary(await getOwnedSession(guide, sessionId)), SessionSummarySchema);
});
