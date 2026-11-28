// packages/contracts/src/client.ts
import type { z } from 'zod';
import type * as Api from './api';
type I<T extends z.ZodTypeAny> = z.input<T>;
type O<T extends z.ZodTypeAny> = z.output<T>;

export interface ApiClient {
  // auth (Better Auth por debajo en la versión HTTP)
  signUp(input: { email: string; password: string; displayName: string; city?: string }): Promise<O<typeof Api.MeSchema>>;
  signIn(input: { email: string; password: string }): Promise<O<typeof Api.MeSchema>>;
  signOut(): Promise<void>;
  me(): Promise<O<typeof Api.MeSchema> | null>;
  updateMe(input: I<typeof Api.MeUpdateSchema>): Promise<O<typeof Api.MeSchema>>;
  // tours
  listTours(): Promise<O<typeof Api.TourSchema>[]>;
  createTour(input: I<typeof Api.TourCreateSchema>): Promise<O<typeof Api.TourSchema>>;
  getTour(tourId: string): Promise<O<typeof Api.TourDetailSchema>>;
  updateTour(tourId: string, input: I<typeof Api.TourUpdateSchema>): Promise<O<typeof Api.TourSchema>>;
  archiveTour(tourId: string): Promise<void>;
  putGlossary(tourId: string, terms: I<typeof Api.GlossaryTermInputSchema>[]): Promise<O<typeof Api.GlossaryTermSchema>[]>;
  cloneDemoTour(): Promise<O<typeof Api.TourSchema>>;
  // sesiones
  createSession(tourId: string, input: I<typeof Api.SessionCreateSchema>): Promise<O<typeof Api.SessionCreatedSchema>>;
  startSession(sessionId: string): Promise<O<typeof Api.SessionStartedSchema>>;
  guideToken(sessionId: string): Promise<O<typeof Api.LiveKitCredentialsSchema>>;
  endSession(sessionId: string): Promise<void>;
  sessionSummary(sessionId: string): Promise<O<typeof Api.SessionSummarySchema>>;
  // público
  joinInfo(code: string): Promise<O<typeof Api.JoinInfoSchema>>;
  listenerToken(code: string, input: I<typeof Api.ListenerTokenRequestSchema>): Promise<O<typeof Api.LiveKitCredentialsSchema>>;
  projectorToken(sessionId: string, key: string): Promise<O<typeof Api.LiveKitCredentialsSchema>>;
  sendFeedback(sessionId: string, input: I<typeof Api.FeedbackCreateSchema>): Promise<void>;
}
/** Error tipado que lanzan todas las implementaciones. */
export class ApiError extends Error {
  constructor(public code: z.infer<typeof Api.ApiErrorCode>, message: string, public status: number, public details?: unknown) { super(message); }
}
