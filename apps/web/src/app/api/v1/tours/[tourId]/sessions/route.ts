import { SessionCreatedSchema, SessionCreateSchema } from '@radioguia/contracts';
import { json, parseBody, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { createSession } from '@/server/sessions';

type Ctx = { params: Promise<{ tourId: string }> };

/** POST /api/v1/tours/:tourId/sessions → 201 SessionCreated (la clave del proyector solo se devuelve aquí). */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { tourId } = await params;
  const input = await parseBody(request, SessionCreateSchema);
  return json(await createSession(guide, tourId, input), SessionCreatedSchema, { status: 201 });
});
