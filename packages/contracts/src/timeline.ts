// packages/contracts/src/timeline.ts
import { z } from 'zod';
import { RealtimeMessageSchema } from './realtime';
import { LangSchema } from './constants';

export const TimelineEntrySchema = z.object({
  atMs: z.number().int().nonnegative(),          // desde el inicio de la grabación
  message: RealtimeMessageSchema,                // sessionId y tiempos se reescriben al reproducir
});
export const TimelineSchema = z.object({
  v: z.literal(1),
  name: z.string(),                              // "demo-catedral"
  durationMs: z.number().int().positive(),
  langs: z.array(LangSchema),
  recordedAt: z.iso.datetime(),
  source: z.enum(['handwritten', 'recorded']),
  audio: z.partialRecord(LangSchema, z.string()).default({}), // rutas relativas a fixtures/demo-replay/
  entries: z.array(TimelineEntrySchema),
});
export type Timeline = z.infer<typeof TimelineSchema>;
