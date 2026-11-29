// API pública del oyente y del proyector (plan A06).
import {
  type FeedbackCreate,
  type JoinInfo,
  type ListenerTokenRequest,
  type LiveKitCredentials,
  SOURCE_LANG,
} from '@radioguia/contracts';
import { ACTIVE_SESSION_STATES, broadcastSession, feedback, guideProfile, newId, tour } from '@radioguia/db';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { getDb } from './db';
import { apiError } from './http';
import { normalizeJoinCode } from './join-code';
import { countListeners, mintToken } from './livekit';
import { PLAN_LIMITS } from './quotas';
import { projectorKeyMatches, type SessionRow } from './sessions';

/** Una sesión terminada se sigue mostrando (estado `ended`) durante 2 h. */
export const ENDED_VISIBLE_MS = 2 * 3600 * 1000;
/** A partir de aquí, 409 SESSION_FULL (el límite de la sala es 150: margen para guía, traductor y proyectores). */
export const FULL_AT = 145;

/** Sesión activa más reciente con ese código, o la última terminada en las últimas 2 h. */
export async function findSessionByCode(rawCode: string): Promise<SessionRow> {
  const code = normalizeJoinCode(rawCode);
  if (!code) throw apiError('NOT_FOUND', 'Código no válido');
  const db = getDb();
  const [active] = await db
    .select()
    .from(broadcastSession)
    .where(and(eq(broadcastSession.joinCode, code), inArray(broadcastSession.state, [...ACTIVE_SESSION_STATES])))
    .orderBy(desc(broadcastSession.createdAt))
    .limit(1);
  if (active) return active;
  const [recent] = await db
    .select()
    .from(broadcastSession)
    .where(
      and(
        eq(broadcastSession.joinCode, code),
        inArray(broadcastSession.state, ['ending', 'ended']),
        gte(broadcastSession.createdAt, new Date(Date.now() - ENDED_VISIBLE_MS - 6 * 3600 * 1000)),
      ),
    )
    .orderBy(desc(broadcastSession.createdAt))
    .limit(1);
  const endedAt = recent?.endedAt ?? (recent?.state === 'ending' ? new Date() : null);
  if (recent && endedAt && Date.now() - endedAt.getTime() <= ENDED_VISIBLE_MS) return recent;
  throw apiError('NOT_FOUND', 'No hay ninguna visita con ese código');
}

async function ownerProfile(s: SessionRow) {
  const db = getDb();
  const [t] = await db.select().from(tour).where(eq(tour.id, s.tourId));
  const [p] = await db.select().from(guideProfile).where(eq(guideProfile.userId, s.ownerId));
  return { tour: t, profile: p };
}

export async function joinInfo(code: string): Promise<JoinInfo> {
  return infoFor(await findSessionByCode(code));
}

/** JoinInfo para el proyector (por id de sesión y su clave). */
export async function projectorInfo(sessionId: string, key: string | null): Promise<JoinInfo> {
  const [s] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, sessionId));
  if (!s) throw apiError('NOT_FOUND', 'Sesión no encontrada');
  if (!key || !projectorKeyMatches(key, s.projectorKeyHash))
    throw apiError('FORBIDDEN', 'Clave de proyector no válida');
  return infoFor(s);
}

async function infoFor(s: SessionRow): Promise<JoinInfo> {
  const { tour: t, profile: p } = await ownerProfile(s);
  return {
    sessionId: s.id,
    joinCode: s.joinCode,
    state: s.state,
    tour: { title: t?.title ?? '', city: t?.city ?? '', guideName: p?.displayName ?? '' },
    langs: [SOURCE_LANG, ...s.targetLangs],
    tipUrl: p?.tipUrl ?? null,
    reviewUrl: p?.reviewUrl ?? null,
  };
}

export async function listenerToken(code: string, input: ListenerTokenRequest): Promise<LiveKitCredentials> {
  const s = await findSessionByCode(code);
  if (s.state !== 'live' && s.state !== 'paused') {
    throw apiError('SESSION_NOT_LIVE', 'La visita aún no ha empezado o ya ha terminado', { state: s.state });
  }
  if (input.lang !== SOURCE_LANG && !s.targetLangs.includes(input.lang)) {
    throw apiError('VALIDATION', `Esta visita no se traduce a ${input.lang}`, {
      langs: [SOURCE_LANG, ...s.targetLangs],
    });
  }
  const { profile } = await ownerProfile(s);
  const max = Math.min(FULL_AT, PLAN_LIMITS[profile?.plan ?? 'guia'].maxListeners);
  if ((await countListeners(s.id)) >= max) throw apiError('SESSION_FULL', 'La visita está completa', { max });
  return mintToken({ role: 'listener', sessionId: s.id, anonId: input.anonId, lang: input.lang });
}

export async function projectorToken(sessionId: string, key: string | null): Promise<LiveKitCredentials> {
  const [s] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, sessionId));
  if (!s) throw apiError('NOT_FOUND', 'Sesión no encontrada');
  if (!key || !projectorKeyMatches(key, s.projectorKeyHash))
    throw apiError('FORBIDDEN', 'Clave de proyector no válida');
  return mintToken({ role: 'projector', sessionId: s.id });
}

export async function addFeedback(sessionId: string, input: FeedbackCreate & { rating: number }): Promise<void> {
  const db = getDb();
  const [s] = await db
    .select({ id: broadcastSession.id })
    .from(broadcastSession)
    .where(eq(broadcastSession.id, sessionId));
  if (!s) throw apiError('NOT_FOUND', 'Sesión no encontrada');
  await db.insert(feedback).values({
    id: newId(),
    sessionId,
    lang: input.lang,
    rating: input.rating,
    comment: input.comment ? input.comment : null,
  });
}
