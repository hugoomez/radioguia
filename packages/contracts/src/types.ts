// Tipos inferidos de los esquemas de api.ts, worker.ts y rpc.ts, para no repetir z.infer en cada consumidor.
import type { z } from 'zod';
import type * as Api from './api';
import type * as Rpc from './rpc';
import type * as Worker from './worker';

export type ApiErrorCodeValue = z.infer<typeof Api.ApiErrorCode>;
export type ApiErrorBody = z.infer<typeof Api.ApiErrorSchema>;
export type Plan = z.infer<typeof Api.PlanSchema>;
export type Me = z.infer<typeof Api.MeSchema>;
export type MeUpdate = z.input<typeof Api.MeUpdateSchema>;
export type GlossaryKindValue = z.infer<typeof Api.GlossaryKind>;
export type GlossaryTermInput = z.input<typeof Api.GlossaryTermInputSchema>;
export type GlossaryTerm = z.infer<typeof Api.GlossaryTermSchema>;
export type VoiceMap = z.infer<typeof Api.VoiceMapSchema>;
export type TourStatusValue = z.infer<typeof Api.TourStatus>;
export type TourCreate = z.input<typeof Api.TourCreateSchema>;
export type TourUpdate = z.input<typeof Api.TourUpdateSchema>;
export type Tour = z.infer<typeof Api.TourSchema>;
export type TourDetail = z.infer<typeof Api.TourDetailSchema>;
export type SessionStateValue = z.infer<typeof Api.SessionState>;
export type SessionCreate = z.input<typeof Api.SessionCreateSchema>;
export type SessionCreated = z.infer<typeof Api.SessionCreatedSchema>;
export type LiveKitCredentials = z.infer<typeof Api.LiveKitCredentialsSchema>;
export type SessionStarted = z.infer<typeof Api.SessionStartedSchema>;
export type JoinInfo = z.infer<typeof Api.JoinInfoSchema>;
export type ListenerTokenRequest = z.infer<typeof Api.ListenerTokenRequestSchema>;
export type FeedbackCreate = z.input<typeof Api.FeedbackCreateSchema>;
export type LangSummary = z.infer<typeof Api.LangSummarySchema>;
export type SessionSummary = z.infer<typeof Api.SessionSummarySchema>;

export type Engine = z.infer<typeof Worker.EngineSchema>;
export type TtsProvider = z.infer<typeof Worker.TtsProviderSchema>;
export type StartSessionRequest = z.infer<typeof Worker.StartSessionRequestSchema>;
export type MetricsBucket = z.infer<typeof Worker.MetricsBucketSchema>;
export type MetricsBatch = z.infer<typeof Worker.MetricsBatchSchema>;
export type WorkerSummary = z.infer<typeof Worker.WorkerSummarySchema>;

export type BackfillRequest = z.infer<typeof Rpc.BackfillRequestSchema>;
export type BackfillResponse = z.infer<typeof Rpc.BackfillResponseSchema>;
export type PingResponse = z.infer<typeof Rpc.PingResponseSchema>;
