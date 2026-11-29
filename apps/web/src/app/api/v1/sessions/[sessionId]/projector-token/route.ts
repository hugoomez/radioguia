import { LiveKitCredentialsSchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { projectorToken } from '@/server/join';

type Ctx = { params: Promise<{ sessionId: string }> };

/** POST /api/v1/sessions/:sessionId/projector-token?k=<clave> → LiveKitCredentials (oculto, sin audio). */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const { sessionId } = await params;
  const key = new URL(request.url).searchParams.get('k');
  return json(await projectorToken(sessionId, key), LiveKitCredentialsSchema);
});
