import { SessionStartedSchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { startSession } from '@/server/sessions';

type Ctx = { params: Promise<{ sessionId: string }> };

/** POST /api/v1/sessions/:sessionId/start → SessionStarted (idempotente). 409 si terminó; 503 sin worker. */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { sessionId } = await params;
  return json(await startSession(guide, sessionId), SessionStartedSchema);
});
