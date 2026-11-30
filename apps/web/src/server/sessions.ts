// Sesiones de emisión (plan A05): crear, abrir (start), token del guía y terminar.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  LIMITS,
  roomName,
  type SessionCreate,
  type SessionCreated,
  type SessionStarted,
  type StartSessionRequest,
} from '@radioguia/contracts';
import { ACTIVE_SESSION_STATES, broadcastSession, type DbOrTx, newId, type SessionState } from '@radioguia/db';
import { and, eq, inArray } from 'drizzle-orm';
import { getDb } from './db';
import { env } from './env';
import { apiError } from './http';
import { generateJoinCode } from './join-code';
import { ensureRoom, mintToken } from './livekit';
import { ensureProfile, monthUsage } from './profile';
import { isQuotaExhausted, PLAN_LIMITS } from './quotas';
import type { GuideIdentity } from './session';
import { getOwnedTour, listGlossary } from './tours';
import { WorkerError, withRetries, workerClient } from './worker-client';

export type SessionRow = typeof broadcastSession.$inferSelect;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Compara una clave de proyector con su hash en tiempo constante. */
export function projectorKeyMatches(key: string, hash: string): boolean {
  const a = Buffer.from(sha256(key), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export const sessionUrls = (sessionId: string, joinCode: string) => ({
  joinUrl: `${env.appUrl}/l/${joinCode}`,
  qrSvgUrl: `${env.appUrl}/api/v1/sessions/${sessionId}/qr.svg`,
  projectorUrl: (key: string) => `${env.appUrl}/p/${sessionId}?k=${encodeURIComponent(key)}`,
});

const isUniqueViolation = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
};

async function activeWithCode(db: DbOrTx, code: string) {
  return db
    .select()
    .from(broadcastSession)
    .where(and(eq(broadcastSession.joinCode, code), inArray(broadcastSession.state, [...ACTIVE_SESSION_STATES])));
}

/** Sesión del guía: 404 si no existe, 403 si es de otro. */
export async function getOwnedSession(guide: GuideIdentity, sessionId: string, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(broadcastSession).where(eq(broadcastSession.id, sessionId));
  if (!row) throw apiError('NOT_FOUND', 'Sesión no encontrada');
  if (row.ownerId !== guide.userId) throw apiError('FORBIDDEN', 'Esta sesión no es tuya');
  return row;
}

export async function setState(sessionId: string, state: SessionState, extra: Partial<SessionRow> = {}) {
  await getDb()
    .update(broadcastSession)
    .set({ ...extra, state })
    .where(eq(broadcastSession.id, sessionId));
}

/** Termina (sin pasar por el worker) las sesiones activas del guía que usan `code`, para reutilizarlo. */
async function releaseOwnCode(guide: GuideIdentity, code: string) {
  const active = await activeWithCode(getDb(), code);
  const foreign = active.find((s) => s.ownerId !== guide.userId);
  if (foreign) throw apiError('VALIDATION', `El código ${code} lo está usando otra sesión activa`, { code });
  for (const s of active) {
    await setState(s.id, 'ended', { endedAt: new Date(), endedReason: 'replaced' });
    if (s.state !== 'scheduled') void workerClient.stop(s.id, 'admin').catch(() => undefined);
  }
}

export async function createSession(
  guide: GuideIdentity,
  tourId: string,
  input: Required<Pick<SessionCreate, 'isDemo'>> & SessionCreate,
): Promise<SessionCreated> {
  const t = await getOwnedTour(guide, tourId);
  const profile = await ensureProfile(guide);
  if (input.customJoinCode) {
    if (!PLAN_LIMITS[profile.plan].customJoinCode) {
      throw apiError('FORBIDDEN', 'Elegir el código de acceso solo está disponible en el plan demo');
    }
    await releaseOwnCode(guide, input.customJoinCode);
  }

  const projectorKey = randomBytes(32).toString('base64url');
  const db = getDb();
  let row: SessionRow | undefined;
  for (let attempt = 0; attempt < 5 && !row; attempt++) {
    const id = newId();
    const joinCode =
      input.customJoinCode ?? (await generateJoinCode(async (c) => (await activeWithCode(db, c)).length > 0));
    try {
      [row] = await db
        .insert(broadcastSession)
        .values({
          id,
          tourId: t.id,
          ownerId: guide.userId,
          joinCode,
          roomName: roomName(id),
          state: 'scheduled',
          targetLangs: t.targetLangs,
          isDemo: input.isDemo,
          projectorKeyHash: sha256(projectorKey),
        })
        .returning();
    } catch (err) {
      if (!isUniqueViolation(err) || input.customJoinCode) throw err;
    }
  }
  if (!row) throw apiError('INTERNAL', 'No se pudo reservar un código de acceso');

  const urls = sessionUrls(row.id, row.joinCode);
  return {
    sessionId: row.id,
    joinCode: row.joinCode,
    joinUrl: urls.joinUrl,
    projectorUrl: urls.projectorUrl(projectorKey),
    qrSvgUrl: urls.qrSvgUrl,
    state: row.state,
  };
}

/** Petición al worker construida desde la BD. */
export async function buildStartRequest(guide: GuideIdentity, s: SessionRow): Promise<StartSessionRequest> {
  const db = getDb();
  const t = await getOwnedTour(guide, s.tourId, db).catch(() => null);
  if (!t) throw apiError('NOT_FOUND', 'El tour de esta sesión ya no existe');
  const profile = await ensureProfile(guide);
  const used = await monthUsage(guide.userId);
  const translator = await mintToken({ role: 'translator', sessionId: s.id }, { serverUrl: env.livekitUrl });
  return {
    sessionId: s.id,
    roomName: s.roomName,
    livekit: { serverUrl: translator.serverUrl, token: translator.token },
    sourceLang: 'es',
    targetLangs: s.targetLangs,
    glossary: (await listGlossary(db, t.id)).slice(0, LIMITS.maxGlossaryTerms),
    tourContext: { title: t.title, description: t.description, city: t.city },
    voices: t.voices,
    engine: 'soniox-cascade',
    ttsProvider: 'soniox',
    limits: {
      maxDurationMin: LIMITS.maxSessionMinutes,
      lazyTts: !s.isDemo,
      captionsOnly: isQuotaExhausted(profile.plan, used),
    },
    isDemo: s.isDemo,
    callback: { baseUrl: env.appUrl, token: env.internalCallbackSecret },
  };
}

const STARTABLE: SessionState[] = ['scheduled', 'starting', 'live', 'paused'];

/** Abre la sala y arranca el worker. Idempotente: el vigilante del guía lo repite si el worker se cae. */
export async function startSession(guide: GuideIdentity, sessionId: string): Promise<SessionStarted> {
  const s = await getOwnedSession(guide, sessionId);
  if (!STARTABLE.includes(s.state)) {
    throw apiError('SESSION_NOT_STARTABLE', `La sesión está en estado ${s.state}`, { state: s.state });
  }
  if (s.state === 'scheduled') await setState(s.id, 'starting');
  await ensureRoom(s.id);
  const request = await buildStartRequest(guide, s);
  try {
    await withRetries(() => workerClient.start(request), 3, 1000);
  } catch (err) {
    if (s.state === 'scheduled' || s.state === 'starting') await setState(s.id, 'failed', { endedReason: 'worker' });
    const message = err instanceof WorkerError ? err.message : String(err);
    throw apiError('WORKER_UNAVAILABLE', 'El servicio de traducción no responde', { reason: message });
  }
  // El worker solo conoce la sesión tras /start (antes respondía 404): en demo se precalienta justo después.
  if (s.isDemo) void workerClient.prewarm(s.id).catch(() => undefined);
  const state: SessionState = s.state === 'paused' ? 'paused' : 'live';
  await setState(s.id, state, { startedAt: s.startedAt ?? new Date() });
  return { state, guide: await mintToken({ role: 'guide', sessionId: s.id, userId: guide.userId }) };
}

export async function guideToken(guide: GuideIdentity, sessionId: string) {
  const s = await getOwnedSession(guide, sessionId);
  if (!STARTABLE.includes(s.state)) {
    throw apiError('SESSION_NOT_STARTABLE', `La sesión está en estado ${s.state}`, { state: s.state });
  }
  return mintToken({ role: 'guide', sessionId: s.id, userId: guide.userId });
}

/** Respaldo si el resumen del worker no llega: `ending` → `ended` a los 30 s. */
export const ENDING_FALLBACK_MS = 30_000;

export async function endSession(guide: GuideIdentity, sessionId: string): Promise<{ state: 'ending' }> {
  const s = await getOwnedSession(guide, sessionId);
  if (s.state === 'ended' || s.state === 'failed') return { state: 'ending' };
  if (s.state === 'scheduled') {
    await setState(s.id, 'ended', { endedAt: new Date(), endedReason: 'guide_ended' });
    return { state: 'ending' };
  }
  await setState(s.id, 'ending');
  await workerClient.stop(s.id, 'guide_ended').catch((err) => console.warn('[sessions] stop del worker falló', err));
  const timer = setTimeout(() => void finishIfStillEnding(s.id), ENDING_FALLBACK_MS);
  timer.unref?.();
  return { state: 'ending' };
}

export async function finishIfStillEnding(sessionId: string, reason = 'guide_ended'): Promise<void> {
  await getDb()
    .update(broadcastSession)
    .set({ state: 'ended', endedAt: new Date(), endedReason: reason })
    .where(and(eq(broadcastSession.id, sessionId), eq(broadcastSession.state, 'ending')));
}
