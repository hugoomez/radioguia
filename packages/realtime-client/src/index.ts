/** Capa cliente de tiempo real (LiveKit + mock). Dueño: A. La API pública (src/api.ts) es contrato. */
export const packageName = '@radioguia/realtime-client' as const;

export type * from './api';
export { useGuideBroadcast, useListenerSession, useProjectorFeed } from './hooks';
export { assertGuideState, assertListenerState, assertProjectorState } from './mock/assert';
export {
  ALL_SCENARIOS,
  GUIDE_STATUSES,
  isMockScenario,
  LISTENER_STATUSES,
  PROJECTOR_STATUSES,
  readMockParams,
} from './mock/scenarios';
export { RealtimeProvider, useRealtimeConfig } from './provider';
