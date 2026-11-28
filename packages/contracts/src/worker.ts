// packages/contracts/src/worker.ts
import { z } from 'zod';
import { SessionIdSchema, TargetLangSchema, LIMITS } from './constants';
import { GlossaryTermSchema, VoiceMapSchema } from './api';

export const EngineSchema = z.enum(['soniox-cascade', 'gemini-live', 'mock']);
export const TtsProviderSchema = z.enum(['soniox', 'cartesia', 'mock']);

export const StartSessionRequestSchema = z.object({
  sessionId: SessionIdSchema,
  roomName: z.string(),
  livekit: z.object({ serverUrl: z.url(), token: z.string() }),   // token del rol translator
  sourceLang: z.literal('es'),
  targetLangs: z.array(TargetLangSchema).min(1).max(LIMITS.maxTargetLangsPerSession),
  glossary: z.array(GlossaryTermSchema).max(LIMITS.maxGlossaryTerms),
  tourContext: z.object({ title: z.string(), description: z.string(), city: z.string() }),
  voices: VoiceMapSchema,
  engine: EngineSchema.default('soniox-cascade'),
  ttsProvider: TtsProviderSchema.default('soniox'),
  limits: z.object({
    maxDurationMin: z.number().int().max(LIMITS.maxSessionMinutes),
    lazyTts: z.boolean(),                   // false en demo
    captionsOnly: z.boolean().default(false), // cuota agotada
  }),
  isDemo: z.boolean(),
  callback: z.object({ baseUrl: z.url(), token: z.string() }), // INTERNAL_CALLBACK_SECRET
});

export const MetricsBucketSchema = z.object({
  lang: TargetLangSchema, fromMs: z.number(), toMs: z.number(),
  lagP50Ms: z.number().int(), lagP95Ms: z.number().int(), lagMaxMs: z.number().int(),
  queueMaxMs: z.number().int(), speedAvg: z.number(),
  segments: z.number().int(), droppedSegments: z.number().int(),
  ttsSeconds: z.number(), sttSeconds: z.number(), listenersMax: z.number().int(), flags: z.number().int(),
});
export const MetricsBatchSchema = z.object({ sessionId: SessionIdSchema, buckets: z.array(MetricsBucketSchema) });
export const WorkerSummarySchema = z.object({
  sessionId: SessionIdSchema, endedReason: z.enum(['guide_ended', 'admin', 'timeout', 'guide_timeout', 'error']),
  durationSec: z.number().int(), speakingSec: z.number().int(), costUsd: z.number(),
  sourceListenersPeak: z.number().int(),
  langs: z.partialRecord(TargetLangSchema, z.object({
    listenersPeak: z.number().int(), lagP50Ms: z.number().int(), lagP95Ms: z.number().int(),
    lagMaxMs: z.number().int(), segments: z.number().int(), droppedSegments: z.number().int(),
    ttsSeconds: z.number(), flags: z.number().int(),
  })),
  transcript: z.array(z.object({ seq: z.number().int(), lang: z.string(), text: z.string(), atMs: z.number() }))
    .optional(), // solo si saveTranscript
});
