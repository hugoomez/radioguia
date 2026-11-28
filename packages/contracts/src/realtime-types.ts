// Tipos inferidos de realtime.ts (realtime.ts se mantiene literal del briefing §6.4).
import type { z } from 'zod';
import type {
  CaptionEventSchema,
  ControlCommandSchema,
  FlagEventSchema,
  LangModeSchema,
  LangStatusSchema,
  RealtimeMessageSchema,
  StatusEventSchema,
} from './realtime';
export type CaptionEvent = z.infer<typeof CaptionEventSchema>;
export type LangMode = z.infer<typeof LangModeSchema>;
export type LangStatus = z.infer<typeof LangStatusSchema>;
export type StatusEvent = z.infer<typeof StatusEventSchema>;
export type ControlCommand = z.infer<typeof ControlCommandSchema>;
export type FlagEvent = z.infer<typeof FlagEventSchema>;
export type RealtimeMessage = z.infer<typeof RealtimeMessageSchema>;
