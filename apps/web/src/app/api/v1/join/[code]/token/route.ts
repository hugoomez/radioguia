import { ListenerTokenRequestSchema, LiveKitCredentialsSchema } from '@radioguia/contracts';
import { json, parseBody, route } from '@/server/http';
import { listenerToken } from '@/server/join';
import { clientIp, tokenLimiter } from '@/server/rate-limit';

type Ctx = { params: Promise<{ code: string }> };

/** POST /api/v1/join/:code/token → LiveKitCredentials del oyente. 10/min por IP. */
export const POST = route(async (request: Request, { params }: Ctx) => {
  tokenLimiter.check(clientIp(request));
  const { code } = await params;
  const input = await parseBody(request, ListenerTokenRequestSchema);
  return json(await listenerToken(code, input), LiveKitCredentialsSchema);
});
