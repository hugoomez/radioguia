import { broadcastSession } from '@radioguia/db';
import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { apiError, route } from '@/server/http';
import { parseQrTheme, qrSvg } from '@/server/qr';
import { sessionUrls } from '@/server/sessions';

type Ctx = { params: Promise<{ sessionId: string }> };

/** GET /api/v1/sessions/:sessionId/qr.svg?theme=dark|light → QR del enlace público (/l/CODE). Público. */
export const GET = route(async (request: Request, { params }: Ctx) => {
  const { sessionId } = await params;
  const [s] = await getDb()
    .select({ id: broadcastSession.id, joinCode: broadcastSession.joinCode })
    .from(broadcastSession)
    .where(eq(broadcastSession.id, sessionId));
  if (!s) throw apiError('NOT_FOUND', 'Sesión no encontrada');
  const theme = parseQrTheme(new URL(request.url).searchParams.get('theme'));
  const svg = await qrSvg(sessionUrls(s.id, s.joinCode).joinUrl, theme);
  return new Response(svg, {
    headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
});
