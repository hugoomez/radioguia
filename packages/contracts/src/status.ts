// packages/contracts/src/status.ts — esquema de docs/plans/status/{A,B,C}.json (00-COMMON K02/K03)
import { z } from 'zod';

export const AgentStatusSchema = z.object({
  agent: z.enum(['A', 'B', 'C']),
  updatedAt: z.iso.datetime({ offset: true }),
  currentTask: z.string().nullable(),
  done: z.array(z.string()),
  ready: z.record(z.string(), z.object({ task: z.string(), pr: z.number().int() })),
});
export type AgentStatus = z.infer<typeof AgentStatusSchema>;
