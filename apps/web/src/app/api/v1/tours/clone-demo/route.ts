import { TourSchema } from '@radioguia/contracts';
import { json, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { cloneDemoTour } from '@/server/tours';

/** POST /api/v1/tours/clone-demo → 201 Tour (copia del tour de Oviedo con su glosario). */
export const POST = route(async (request: Request) => {
  const guide = await requireGuide(request);
  return json(await cloneDemoTour(guide), TourSchema, { status: 201 });
});
