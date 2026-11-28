// packages/contracts/src/api.ts
import { z } from 'zod';
import { LangSchema, TargetLangSchema, JoinCodeSchema, SessionIdSchema, LIMITS } from './constants';

export const ApiErrorCode = z.enum([
  'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'VALIDATION', 'QUOTA_EXCEEDED',
  'SESSION_NOT_STARTABLE', 'SESSION_NOT_LIVE', 'SESSION_FULL', 'RATE_LIMITED',
  'WORKER_UNAVAILABLE', 'INTERNAL',
]);
export const ApiErrorSchema = z.object({
  error: z.object({ code: ApiErrorCode, message: z.string(), details: z.unknown().optional() }),
});

export const PlanSchema = z.enum(['free', 'guia', 'empresa', 'evento', 'demo']);
export const MeSchema = z.object({
  userId: z.string(), email: z.email(), displayName: z.string().min(1).max(60),
  city: z.string().max(60), tipUrl: z.url().nullable(), reviewUrl: z.url().nullable(),
  plan: PlanSchema,
  usage: z.object({ month: z.string(), translationMinutes: z.number(), quotaMinutes: z.number() }),
});
export const MeUpdateSchema = MeSchema.pick({ displayName: true, city: true, tipUrl: true, reviewUrl: true }).partial();

export const GlossaryKind = z.enum(['place', 'person', 'art', 'other']);
export const GlossaryTermInputSchema = z.object({
  term: z.string().trim().min(1).max(80),          // en español, tal como lo dice el guía
  kind: GlossaryKind.default('other'),
  translations: z.partialRecord(TargetLangSchema, z.string().trim().min(1).max(120)).default({}),
  // vacío para un idioma = mantener el término tal cual
});
export const GlossaryTermSchema = GlossaryTermInputSchema.extend({ id: z.string() });

export const VoiceMapSchema = z.partialRecord(TargetLangSchema, z.string().min(1));
export const TourStatus = z.enum(['draft', 'ready', 'archived']);
export const TourCreateSchema = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(''),
  city: z.string().trim().max(60).default('Oviedo'),
  targetLangs: z.array(TargetLangSchema).min(1).max(LIMITS.maxTargetLangsPerSession),
  voices: VoiceMapSchema.default({}),
  saveTranscript: z.boolean().default(false),
});
export const TourUpdateSchema = TourCreateSchema.partial().extend({ status: TourStatus.optional() });
export const TourSchema = TourCreateSchema.extend({
  id: z.string(), status: TourStatus, glossaryCount: z.number().int(),
  lastSessionAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
});
export const TourDetailSchema = TourSchema.extend({ glossary: z.array(GlossaryTermSchema) });

export const SessionState = z.enum(['scheduled', 'starting', 'live', 'paused', 'ending', 'ended', 'failed']);
export const SessionCreateSchema = z.object({
  isDemo: z.boolean().default(false),
  customJoinCode: JoinCodeSchema.optional(), // solo plan demo (p. ej. "OVIEDO")
});
export const SessionCreatedSchema = z.object({
  sessionId: SessionIdSchema, joinCode: JoinCodeSchema, joinUrl: z.url(),
  projectorUrl: z.url(), qrSvgUrl: z.url(), state: SessionState,
});
export const LiveKitCredentialsSchema = z.object({
  serverUrl: z.url(), token: z.string(), roomName: z.string(), identity: z.string(),
  expiresAt: z.iso.datetime(),
});
export const SessionStartedSchema = z.object({ state: SessionState, guide: LiveKitCredentialsSchema });

export const JoinInfoSchema = z.object({
  sessionId: SessionIdSchema, joinCode: JoinCodeSchema, state: SessionState,
  tour: z.object({ title: z.string(), city: z.string(), guideName: z.string() }),
  langs: z.array(LangSchema),      // incluye 'es' siempre (voz original)
  tipUrl: z.url().nullable(), reviewUrl: z.url().nullable(),
});
export const ListenerTokenRequestSchema = z.object({
  anonId: z.string().regex(/^[a-z0-9]{16}$/), // generado y guardado en localStorage
  lang: LangSchema,
});

export const FeedbackCreateSchema = z.object({
  lang: LangSchema, rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional(),
});

export const LangSummarySchema = z.object({
  listenersPeak: z.number().int(), lagP50Ms: z.number().int(), lagP95Ms: z.number().int(),
  lagMaxMs: z.number().int(), segments: z.number().int(), droppedSegments: z.number().int(),
  ttsSeconds: z.number(), flags: z.number().int(),
});
export const SessionSummarySchema = z.object({
  sessionId: SessionIdSchema, tourTitle: z.string(), state: SessionState,
  startedAt: z.iso.datetime().nullable(), endedAt: z.iso.datetime().nullable(),
  durationSec: z.number().int(), speakingSec: z.number().int(),
  sourceListenersPeak: z.number().int(),
  langs: z.partialRecord(TargetLangSchema, LangSummarySchema),
  costUsd: z.number(), feedback: z.object({ count: z.number().int(), avg: z.number().nullable(),
    comments: z.array(z.object({ lang: LangSchema, rating: z.number().int(), comment: z.string() })) }),
});
