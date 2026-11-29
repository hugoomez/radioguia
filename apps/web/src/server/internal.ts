// Endpoints internos (plan A13): callbacks del worker (métricas y resumen) y webhook de LiveKit.
import { timingSafeEqual } from 'node:crypto';
import type { MetricsBatch, WorkerSummary } from '@radioguia/contracts';
import { broadcastSession, sessionMetric, tour, transcriptSegment } from '@radioguia/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { WebhookReceiver } from 'livekit-server-sdk';
import { getDb } from './db';
import { env } from './env';
import { apiError } from './http';
import { buildStartRequest, type SessionRow } from './sessions';
import { addUsage, languageMinutes } from './usage';
import { withRetries, workerClient } from './worker-client';

/** `Authorization: Bearer ${INTERNAL_CALLBACK_SECRET}` en tiempo constante; si no, 401. */
export function requireInternal(request: Request): void {
  const got = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${env.internalCallbackSecret}`);
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
    throw apiError('UNAUTHORIZED', 'Callback interno sin credenciales válidas');
  }
}

async function getSession(sessionId: string): Promise<SessionRow> {
  const [s] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, sessionId));
  if (!s) throw apiError('NOT_FOUND', 'Sesión no encontrada');
  return s;
}

export async function saveMetrics(sessionId: string, batch: MetricsBatch): Promise<void> {
  if (batch.sessionId !== sessionId) throw apiError('VALIDATION', 'sessionId no coincide');
  await getSession(sessionId);
  if (batch.buckets.length === 0) return;
  await getDb()
    .insert(sessionMetric)
    .values(
      batch.buckets.map((b) => ({
        sessionId,
        lang: b.lang,
        fromMs: Math.round(b.fromMs),
        toMs: Math.round(b.toMs),
        lagP50Ms: b.lagP50Ms,
        lagP95Ms: b.lagP95Ms,
        lagMaxMs: b.lagMaxMs,
        queueMaxMs: b.queueMaxMs,
        speedAvg: b.speedAvg,
        segments: b.segments,
        droppedSegments: b.droppedSegments,
        ttsSeconds: b.ttsSeconds,
        sttSeconds: b.sttSeconds,
        listenersMax: b.listenersMax,
        flags: b.flags,
      })),
    );
}

/**
 * WorkerSummary → `summary`, `ended_at`, `state = ended`, minutos-idioma del mes y transcripción (si el tour la
 * guarda). Idempotente: si el resumen ya estaba, no vuelve a sumar consumo.
 */
export async function saveSummary(sessionId: string, summary: WorkerSummary): Promise<void> {
  if (summary.sessionId !== sessionId) throw apiError('VALIDATION', 'sessionId no coincide');
  const s = await getSession(sessionId);
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(broadcastSession)
      .set({
        summary,
        state: 'ended',
        endedAt: s.endedAt ?? new Date(),
        endedReason: summary.endedReason,
        startedAt: s.startedAt ?? new Date(Date.now() - summary.durationSec * 1000),
      })
      .where(and(eq(broadcastSession.id, sessionId), isNull(broadcastSession.summary)))
      .returning({ id: broadcastSession.id });
    if (updated.length === 0) return; // ya procesado
    await addUsage(tx, s.ownerId, languageMinutes(summary));
    const [t] = await tx.select({ save: tour.saveTranscript }).from(tour).where(eq(tour.id, s.tourId));
    if (t?.save && summary.transcript?.length) {
      await tx
        .insert(transcriptSegment)
        .values(summary.transcript.map((x) => ({ sessionId, seq: x.seq, lang: x.lang, text: x.text, atMs: x.atMs })));
    }
  });
}

// ---------------------------------------------------------------- webhook de LiveKit
export type WebhookOutcome = 'ignored' | 'restarted' | 'ended';

const sessionIdFromRoom = (name: string | undefined) => (name?.startsWith('rg_') ? name.slice(3) : null);

/** Verifica la firma (`Authorization` = JWT con el SHA-256 del cuerpo) y procesa el evento. */
export async function handleLivekitWebhook(body: string, authHeader: string | null): Promise<WebhookOutcome> {
  const receiver = new WebhookReceiver(env.livekitApiKey, env.livekitApiSecret);
  let event: Awaited<ReturnType<WebhookReceiver['receive']>>;
  try {
    event = await receiver.receive(body, authHeader ?? undefined);
  } catch {
    throw apiError('UNAUTHORIZED', 'Firma del webhook no válida');
  }
  const sessionId = sessionIdFromRoom(event.room?.name);
  if (!sessionId) return 'ignored';
  const [s] = await getDb().select().from(broadcastSession).where(eq(broadcastSession.id, sessionId));
  if (!s) return 'ignored';

  if (event.event === 'participant_left' && event.participant?.identity === 'translator') {
    if (s.state !== 'live' && s.state !== 'paused') return 'ignored';
    // El worker se ha ido de una sesión en directo: se le vuelve a pedir que entre (start es idempotente).
    const owner = { userId: s.ownerId, email: '', name: '' };
    try {
      const request = await buildStartRequest(owner, s);
      await withRetries(() => workerClient.start(request), 3, 1000);
      return 'restarted';
    } catch (err) {
      console.warn('[webhook] no se pudo relanzar el worker', err);
      return 'ignored';
    }
  }

  if (event.event === 'room_finished') {
    const done = await getDb()
      .update(broadcastSession)
      .set({ state: 'ended', endedAt: new Date(), endedReason: s.endedReason ?? 'room_finished' })
      .where(
        and(
          eq(broadcastSession.id, sessionId),
          inArray(broadcastSession.state, ['scheduled', 'starting', 'live', 'paused', 'ending']),
        ),
      )
      .returning({ id: broadcastSession.id });
    return done.length ? 'ended' : 'ignored';
  }
  return 'ignored';
}
