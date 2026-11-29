import { TourDetailSchema, TourSchema, TourUpdateSchema } from '@radioguia/contracts';
import { json, parseBody, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { archiveTour, getTourDetail, updateTour } from '@/server/tours';

type Ctx = { params: Promise<{ tourId: string }> };

/** GET /api/v1/tours/:tourId → TourDetail (con glosario). */
export const GET = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { tourId } = await params;
  return json(await getTourDetail(guide, tourId), TourDetailSchema);
});

/** PATCH /api/v1/tours/:tourId → Tour. */
export const PATCH = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { tourId } = await params;
  const patch = await parseBody(request, TourUpdateSchema);
  return json(await updateTour(guide, tourId, patch), TourSchema);
});

/** DELETE /api/v1/tours/:tourId → 204 (archiva). */
export const DELETE = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { tourId } = await params;
  await archiveTour(guide, tourId);
  return new Response(null, { status: 204 });
});
