import { z } from 'zod';
import { json, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { endSession } from '@/server/sessions';

type Ctx = { params: Promise<{ sessionId: string }> };
const EndedSchema = z.object({ state: z.literal('ending') });

/** POST /api/v1/sessions/:sessionId/end → { state: 'ending' }. El paso a `ended` llega con el resumen del worker. */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { sessionId } = await params;
  return json(await endSession(guide, sessionId), EndedSchema);
});
