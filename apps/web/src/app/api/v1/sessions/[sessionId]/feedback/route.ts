import { FeedbackCreateSchema } from '@radioguia/contracts';
import { parseBody, route } from '@/server/http';
import { addFeedback } from '@/server/join';
import { clientIp, feedbackLimiter } from '@/server/rate-limit';

type Ctx = { params: Promise<{ sessionId: string }> };

/** POST /api/v1/sessions/:sessionId/feedback → 201. Público, 3/min por IP; no se guarda la IP. */
export const POST = route(async (request: Request, { params }: Ctx) => {
  feedbackLimiter.check(clientIp(request));
  const { sessionId } = await params;
  const input = await parseBody(request, FeedbackCreateSchema);
  await addFeedback(sessionId, input);
  return new Response(null, { status: 201 });
});
