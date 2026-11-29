import { GlossaryTermSchema } from '@radioguia/contracts';
import { z } from 'zod';
import { parseGlossaryCsv } from '@/server/glossary-csv';
import { apiError, json, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { putGlossary } from '@/server/tours';

type Ctx = { params: Promise<{ tourId: string }> };
const GlossaryListSchema = z.object({ terms: z.array(GlossaryTermSchema) });
const MAX_BYTES = 200_000;

/**
 * POST /api/v1/tours/:tourId/glossary/import (EXTRA, A19) — cuerpo `text/csv` con `term,kind,en,fr,de,it,pt`.
 * Reemplaza el glosario como `PUT glossary` (mismas reglas: máx. 200, sin duplicados normalizados).
 */
export const POST = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { tourId } = await params;
  const text = await request.text();
  if (text.length > MAX_BYTES) throw apiError('VALIDATION', 'El CSV es demasiado grande');
  return json({ terms: await putGlossary(guide, tourId, parseGlossaryCsv(text)) }, GlossaryListSchema);
});
