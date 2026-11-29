/** Esquema Drizzle, migraciones y seed. Dueño: A (ver docs/plans/ownership.json). */
export const packageName = '@radioguia/db' as const;

export * from './client';
export { DEMO_TOUR, DEMO_TOUR_ID, DEMO_USER } from './demo';
export * from './ids';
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
// Migraciones y seed leen ficheros del disco: van por subrutas para que Next no los empaquete.
//   import { runMigrations } from '@radioguia/db/migrate';  import { seed } from '@radioguia/db/seed';
