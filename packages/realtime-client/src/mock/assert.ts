// Validación de forma de los estados que devuelven los hooks (tests y depuración).
import {
  CaptionEventSchema,
  LangSchema,
  LangStatusSchema,
  SessionSummarySchema,
  StatusEventSchema,
} from '@radioguia/contracts';
import type { CaptionLine, GuideState, LaneState, ListenerState, ProjectorState } from '../api';
import { GUIDE_STATUSES, LISTENER_STATUSES, PROJECTOR_STATUSES } from './scenarios';

function fail(where: string, msg: string): never {
  throw new Error(`${where}: ${msg}`);
}
function assertCaption(where: string, c: CaptionLine | null): void {
  if (c === null) return;
  if (!LangSchema.safeParse(c.lang).success) fail(where, `lang no válido ${c.lang}`);
  if (!Number.isInteger(c.seq) || c.seq < 0) fail(where, 'seq');
  if (typeof c.text !== 'string' || !['partial', 'final'].includes(c.kind)) fail(where, 'texto o kind');
  if (typeof c.skipped !== 'boolean' || !Number.isFinite(c.atMs)) fail(where, 'skipped o atMs');
}
function assertStatus(where: string, s: unknown): void {
  if (s !== null && !StatusEventSchema.safeParse(s).success) fail(where, 'session no cumple StatusEventSchema');
}

export function assertListenerState(s: ListenerState): void {
  const w = 'ListenerState';
  if (!(LISTENER_STATUSES as readonly string[]).includes(s.status)) fail(w, `status ${s.status}`);
  if (!LangSchema.safeParse(s.lang).success) fail(w, 'lang');
  assertCaption(w, s.current);
  if (s.history.length > 50) fail(w, 'history > 50');
  for (const h of s.history) {
    assertCaption(w, h);
    if (h.kind !== 'final' || h.lang !== s.lang) fail(w, 'history solo con finales del idioma actual');
  }
  if (s.langStatus !== null && !LangStatusSchema.safeParse(s.langStatus).success) fail(w, 'langStatus');
  assertStatus(w, s.session);
  if (s.audio.volume < 0 || s.audio.volume > 1) fail(w, 'volumen');
  if (!Number.isInteger(s.reconnectAttempt) || s.reconnectAttempt < 0) fail(w, 'reconnectAttempt');
}

export function assertGuideState(s: GuideState): void {
  const w = 'GuideState';
  if (!(GUIDE_STATUSES as readonly string[]).includes(s.status)) fail(w, `status ${s.status}`);
  if (s.checks.length !== 5) fail(w, 'checks');
  if (s.micLevel < 0 || s.micLevel > 1) fail(w, 'micLevel');
  assertCaption(w, s.sourceCaption);
  if (s.sourceCaption && s.sourceCaption.lang !== 'es') fail(w, 'sourceCaption debe ser es');
  assertStatus(w, s.session);
}

function assertLane(w: string, l: LaneState): void {
  assertCaption(w, l.current);
  for (const h of l.history) assertCaption(w, h);
  if (l.status !== null && !LangStatusSchema.safeParse(l.status).success) fail(w, 'lane.status');
  if (!Number.isInteger(l.listeners) || l.listeners < 0) fail(w, 'lane.listeners');
}

export function assertProjectorState(s: ProjectorState): void {
  const w = 'ProjectorState';
  if (!(PROJECTOR_STATUSES as readonly string[]).includes(s.status)) fail(w, `status ${s.status}`);
  if (s.lanes.length > 0 && s.lanes[0]?.lang !== 'es') fail(w, "el primer carril debe ser 'es'");
  for (const l of s.lanes) assertLane(w, l);
  assertStatus(w, s.session);
  if (s.summary !== null && !SessionSummarySchema.safeParse(s.summary).success) fail(w, 'summary');
  if (s.listenersTotal !== s.lanes.reduce((a, l) => a + l.listeners, 0)) fail(w, 'listenersTotal');
}

export { CaptionEventSchema };
