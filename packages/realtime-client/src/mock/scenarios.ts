// Escenarios que acepta el driver simulado vía ?mock=<escenario> (MockScenario de api.ts).
import type { GuideStatus, ListenerStatus, MockScenario, ProjectorStatus } from '../api';

export const LISTENER_STATUSES = [
  'loading',
  'not_found',
  'scheduled',
  'ready',
  'connecting',
  'waiting_guide',
  'live',
  'audio_blocked',
  'reconnecting',
  'degraded',
  'captions_only',
  'paused',
  'ended',
  'full',
  'unsupported',
  'backgrounded',
  'offline',
] as const satisfies readonly ListenerStatus[];

export const GUIDE_STATUSES = [
  'idle',
  'preflight',
  'ready',
  'connecting',
  'live',
  'mic_muted',
  'paused',
  'reconnecting',
  'worker_down',
  'ending',
  'ended',
  'error',
] as const satisfies readonly GuideStatus[];

export const PROJECTOR_STATUSES = [
  'connecting',
  'waiting',
  'live',
  'summary',
  'replay',
  'error',
] as const satisfies readonly ProjectorStatus[];

export const ALL_SCENARIOS: readonly MockScenario[] = [
  'demo',
  ...new Set<MockScenario>([...LISTENER_STATUSES, ...GUIDE_STATUSES, ...PROJECTOR_STATUSES]),
];

export function isMockScenario(value: string | null | undefined): value is MockScenario {
  return !!value && (ALL_SCENARIOS as readonly string[]).includes(value);
}

/** Lee ?mock=, ?speed= y ?mute= de la URL actual (solo en el navegador). */
export function readMockParams(search?: string): { scenario: MockScenario; speed: number; mute: boolean } {
  const q = new URLSearchParams(search ?? (typeof window === 'undefined' ? '' : window.location.search));
  const mock = q.get('mock');
  const speed = Number(q.get('speed') ?? '1');
  return {
    scenario: isMockScenario(mock) ? mock : 'demo',
    speed: Number.isFinite(speed) && speed > 0 ? Math.min(speed, 20) : 1,
    mute: q.get('mute') === '1',
  };
}
