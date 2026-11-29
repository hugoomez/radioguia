import { JoinInfoSchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { projectorInfo } from '@/server/join';

type Ctx = { params: Promise<{ sessionId: string }> };

/**
 * GET /api/v1/sessions/:sessionId/projector-info?k=<clave> → JoinInfo (título, código, idiomas, estado).
 * El proyector solo conoce el id de sesión y su clave; con esto pinta la portada y el QR (plan A11).
 */
export const GET = route(async (request: Request, { params }: Ctx) => {
  const { sessionId } = await params;
  const key = new URL(request.url).searchParams.get('k');
  return json(await projectorInfo(sessionId, key), JoinInfoSchema, { headers: { 'cache-control': 'no-store' } });
});
