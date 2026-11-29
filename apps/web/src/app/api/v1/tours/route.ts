import { TourCreateSchema, TourSchema } from '@radioguia/contracts';
import { z } from 'zod';
import { json, parseBody, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { createTour, listTours } from '@/server/tours';

const TourListSchema = z.object({ tours: z.array(TourSchema) });

/** GET /api/v1/tours → { tours } (sin archivados). */
export const GET = route(async (request: Request) => {
  const guide = await requireGuide(request);
  return json({ tours: await listTours(guide) }, TourListSchema);
});

/** POST /api/v1/tours → 201 Tour. 402 QUOTA_EXCEEDED si el plan no admite tantos idiomas. */
export const POST = route(async (request: Request) => {
  const guide = await requireGuide(request);
  const input = await parseBody(request, TourCreateSchema);
  return json(await createTour(guide, input), TourSchema, { status: 201 });
});
