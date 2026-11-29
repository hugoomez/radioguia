import { LiveKitCredentialsSchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { guideToken } from '@/server/sessions';

type Ctx = { params: Promise<{ sessionId: string }> };

/** POST /api/v1/sessions/:sessionId/token/guide → LiveKitCredentials (para reconectar). */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { sessionId } = await params;
  return json(await guideToken(guide, sessionId), LiveKitCredentialsSchema);
});
