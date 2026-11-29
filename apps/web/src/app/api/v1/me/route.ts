import { MeSchema, MeUpdateSchema } from '@radioguia/contracts';
import { json, parseBody, route } from '@/server/http';
import { buildMe, updateProfile } from '@/server/profile';
import { requireGuide } from '@/server/session';

/** GET /api/v1/me → Me (crea el perfil del guía al primer acceso). */
export const GET = route(async (request: Request) => {
  const guide = await requireGuide(request);
  return json(await buildMe(guide), MeSchema);
});

/** PATCH /api/v1/me → Me. */
export const PATCH = route(async (request: Request) => {
  const guide = await requireGuide(request);
  const patch = await parseBody(request, MeUpdateSchema);
  return json(await updateProfile(guide, patch), MeSchema);
});
