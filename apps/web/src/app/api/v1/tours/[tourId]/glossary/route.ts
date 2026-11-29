import { GlossaryTermSchema } from '@radioguia/contracts';
import { z } from 'zod';
import { json, parseBody, route } from '@/server/http';
import { requireGuide } from '@/server/session';
import { GlossaryPutSchema, putGlossary } from '@/server/tours';

type Ctx = { params: Promise<{ tourId: string }> };
const GlossaryListSchema = z.object({ terms: z.array(GlossaryTermSchema) });

/** PUT /api/v1/tours/:tourId/glossary → { terms } (reemplaza todo; máx. 200; sin duplicados normalizados). */
export const PUT = route(async (request: Request, { params }: Ctx) => {
  const guide = await requireGuide(request);
  const { tourId } = await params;
  const { terms } = await parseBody(request, GlossaryPutSchema);
  return json({ terms: await putGlossary(guide, tourId, terms) }, GlossaryListSchema);
});
