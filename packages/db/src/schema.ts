/**
 * Esquema de la base de datos (BRIEFING §7). Las tablas de Better Auth están en `auth-schema.ts`, generado con
 * `pnpm --filter @radioguia/db auth:generate`; aquí se reexportan para que drizzle-kit vea un único esquema.
 * Solo imports de tipos desde @radioguia/contracts: drizzle-kit carga este fichero por su cuenta.
 */
import type { Lang, TargetLang } from '@radioguia/contracts';
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  char,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { user } from './auth-schema';

export * from './auth-schema';

export type Plan = 'free' | 'guia' | 'empresa' | 'evento' | 'demo';
export type TourStatus = 'draft' | 'ready' | 'archived';
export type SessionState = 'scheduled' | 'starting' | 'live' | 'paused' | 'ending' | 'ended' | 'failed';
export type GlossaryKind = 'place' | 'person' | 'art' | 'other';

/** Estados en los que una sesión "ocupa" su código de acceso (UNIQUE parcial de `join_code`). */
export const ACTIVE_SESSION_STATES = [
  'scheduled',
  'starting',
  'live',
  'paused',
] as const satisfies readonly SessionState[];

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

export const guideProfile = pgTable('guide_profile', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  displayName: text('display_name').notNull(),
  city: text('city').notNull().default(''),
  tipUrl: text('tip_url'),
  reviewUrl: text('review_url'),
  plan: text('plan').$type<Plan>().notNull().default('guia'),
  createdAt: createdAt(),
});

export const tour = pgTable(
  'tour',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    city: text('city').notNull().default(''),
    sourceLang: text('source_lang').$type<'es'>().notNull().default('es'),
    targetLangs: text('target_langs').array().$type<TargetLang[]>().notNull(),
    voices: jsonb('voices').$type<Partial<Record<TargetLang, string>>>().notNull().default({}),
    saveTranscript: boolean('save_transcript').notNull().default(false),
    status: text('status').$type<TourStatus>().notNull().default('draft'),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index('tour_owner_status_idx').on(t.ownerId, t.status)],
);

export const glossaryTerm = pgTable(
  'glossary_term',
  {
    id: text('id').primaryKey(),
    tourId: text('tour_id')
      .notNull()
      .references(() => tour.id, { onDelete: 'cascade' }),
    term: text('term').notNull(),
    termNorm: text('term_norm').notNull(),
    kind: text('kind').$type<GlossaryKind>().notNull().default('other'),
    translations: jsonb('translations').$type<Partial<Record<TargetLang, string>>>().notNull().default({}),
    /** Orden en que el guía escribió los términos (PUT reemplaza todo en una transacción). */
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('glossary_term_tour_norm_uq').on(t.tourId, t.termNorm)],
);

export const broadcastSession = pgTable(
  'broadcast_session',
  {
    id: text('id').primaryKey(),
    tourId: text('tour_id')
      .notNull()
      .references(() => tour.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    joinCode: char('join_code', { length: 6 }).notNull(),
    roomName: text('room_name').notNull(),
    state: text('state').$type<SessionState>().notNull().default('scheduled'),
    targetLangs: text('target_langs').array().$type<TargetLang[]>().notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    projectorKeyHash: text('projector_key_hash').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    endedReason: text('ended_reason'),
    summary: jsonb('summary'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('broadcast_session_active_join_code_uq')
      .on(t.joinCode)
      .where(sql`${t.state} in ('scheduled', 'starting', 'live', 'paused')`),
    index('broadcast_session_tour_created_idx').on(t.tourId, t.createdAt.desc()),
    index('broadcast_session_join_code_idx').on(t.joinCode, t.createdAt.desc()),
  ],
);

export const sessionMetric = pgTable(
  'session_metric',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => broadcastSession.id, { onDelete: 'cascade' }),
    lang: text('lang').$type<TargetLang>().notNull(),
    fromMs: bigint('from_ms', { mode: 'number' }).notNull(),
    toMs: bigint('to_ms', { mode: 'number' }).notNull(),
    lagP50Ms: integer('lag_p50_ms').notNull(),
    lagP95Ms: integer('lag_p95_ms').notNull(),
    lagMaxMs: integer('lag_max_ms').notNull(),
    queueMaxMs: integer('queue_max_ms').notNull(),
    speedAvg: doublePrecision('speed_avg').notNull(),
    segments: integer('segments').notNull(),
    droppedSegments: integer('dropped_segments').notNull(),
    ttsSeconds: doublePrecision('tts_seconds').notNull(),
    sttSeconds: doublePrecision('stt_seconds').notNull(),
    listenersMax: integer('listeners_max').notNull(),
    flags: integer('flags').notNull(),
  },
  (t) => [index('session_metric_session_lang_from_idx').on(t.sessionId, t.lang, t.fromMs)],
);

/** Sin IP ni identificador del oyente (privacidad, §7). */
export const feedback = pgTable(
  'feedback',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => broadcastSession.id, { onDelete: 'cascade' }),
    lang: text('lang').$type<Lang>().notNull(),
    rating: smallint('rating').notNull(),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (t) => [
    index('feedback_session_idx').on(t.sessionId),
    check('feedback_rating_range', sql`${t.rating} between 1 and 5`),
  ],
);

/** Solo si `tour.save_transcript`; se borra a los 30 días (`deleteOldTranscripts`). */
export const transcriptSegment = pgTable(
  'transcript_segment',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => broadcastSession.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    lang: text('lang').notNull(),
    text: text('text').notNull(),
    atMs: doublePrecision('at_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('transcript_segment_session_idx').on(t.sessionId, t.lang, t.seq)],
);

export const usageMonth = pgTable(
  'usage_month',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** `YYYY-MM` */
    month: char('month', { length: 7 }).notNull(),
    translationMinutes: numeric('translation_minutes', { mode: 'number' }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.month] })],
);
