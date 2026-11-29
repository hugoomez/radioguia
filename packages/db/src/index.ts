/** Esquema Drizzle, migraciones y seed. Dueño: A (ver docs/plans/ownership.json). */
export const packageName = '@radioguia/db' as const;

export * from './client';
export * from './ids';
export * from './migrate';
export * from './normalize';
export type { GlossaryKind, Plan, SessionState, TourStatus } from './schema';
export * as schema from './schema';
export {
  ACTIVE_SESSION_STATES,
  broadcastSession,
  feedback,
  glossaryTerm,
  guideProfile,
  sessionMetric,
  tour,
  transcriptSegment,
  usageMonth,
} from './schema';
export { DEMO_TOUR, DEMO_TOUR_ID, DEMO_USER, loadDemoGlossary, seed } from './seed';
