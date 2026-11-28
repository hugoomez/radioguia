// packages/contracts/src/realtime.ts
import { z } from 'zod';
import { LangSchema, TargetLangSchema, SessionIdSchema, LIMITS } from './constants';

/**
 * Subtítulo. Para cada idioma hay una secuencia `seq` creciente.
 * - kind 'partial': texto provisional del segmento abierto `seq`; cada nuevo parcial REEMPLAZA al anterior con el mismo seq.
 * - kind 'final': texto definitivo del segmento `seq`; no vuelve a cambiar. El siguiente parcial usa seq+1.
 * Tiempos en epoch ms del reloj del WORKER (ver RPC ping para sincronizar).
 */
export const CaptionEventSchema = z.object({
  v: z.literal(1), type: z.literal('caption'), sessionId: SessionIdSchema,
  lang: LangSchema, seq: z.number().int().nonnegative(),
  kind: z.enum(['partial', 'final']),
  text: z.string().max(LIMITS.captionMaxChars),
  srcStartMs: z.number().optional(),   // cuando el guía empezó a decir lo que cubre este segmento
  srcEndMs: z.number().optional(),     // cuando terminó
  emittedAtMs: z.number(),
  audio: z.object({                    // solo en finales de idiomas destino con TTS
    plannedStartMs: z.number(),        // estimación de cuándo empieza a sonar en el worker
    durationMs: z.number().int(),
    speed: z.number().min(0.6).max(1.5),
    skipped: z.boolean(),              // true si se descartó por ponerse al día (solo subtítulo)
  }).optional(),
});

export const LangModeSchema = z.enum(['normal', 'catchup', 'captions_only', 'degraded', 'off']);
export const LangStatusSchema = z.object({
  listeners: z.number().int(), ttsActive: z.boolean(), mode: LangModeSchema,
  lagMs: z.number().int(),     // retraso del último segmento reproducido
  lagP50Ms: z.number().int(), lagP95Ms: z.number().int(), // ventana móvil de 60 s
  queueMs: z.number().int(),   // audio pendiente de sonar en el worker
  speed: z.number(),           // velocidad actual del TTS
  speaking: z.boolean(),       // queueMs > 0 → "traducción sonando"
});
export const StatusEventSchema = z.object({
  v: z.literal(1), type: z.literal('status'), sessionId: SessionIdSchema, atMs: z.number(),
  state: z.enum(['starting', 'live', 'paused', 'ending', 'ended', 'error']),
  endedReason: z.string().optional(),
  guide: z.object({ connected: z.boolean(), micPublished: z.boolean(), speaking: z.boolean() }),
  sourceListeners: z.number().int(),            // oyentes en español
  langs: z.partialRecord(TargetLangSchema, LangStatusSchema),
  alert: z.enum(['none', 'lag_high', 'guide_lost', 'engine_error']).default('none'),
  elapsedSec: z.number().int(), speakingSec: z.number().int(),
  costUsd: z.number(),                          // acumulado, para el proyector
  flagsTotal: z.number().int(),
});

export const ControlCommandSchema = z.object({
  v: z.literal(1), type: z.literal('control'),
  action: z.enum(['pause', 'resume', 'flush']), atMs: z.number(),
});

export const FlagEventSchema = z.object({
  v: z.literal(1), type: z.literal('flag'), lang: TargetLangSchema, seq: z.number().int(),
  reason: z.enum(['not_understood', 'wrong_name']),
});

export const RealtimeMessageSchema = z.discriminatedUnion('type', [
  CaptionEventSchema, StatusEventSchema, ControlCommandSchema, FlagEventSchema,
]);
