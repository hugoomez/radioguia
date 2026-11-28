// packages/contracts/src/rpc.ts
import { z } from 'zod';
import { LangSchema, LIMITS } from './constants';
import { CaptionEventSchema } from './realtime';

export const BackfillRequestSchema = z.object({ lang: LangSchema, sinceSeq: z.number().int().min(-1) });
export const BackfillResponseSchema = z.object({
  captions: z.array(CaptionEventSchema).max(LIMITS.backfillMaxSegments), // solo finales, en orden
});
export const PingResponseSchema = z.object({ workerNowMs: z.number() });
