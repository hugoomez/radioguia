CREATE TABLE "broadcast_session" (
	"id" text PRIMARY KEY NOT NULL,
	"tour_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"join_code" char(6) NOT NULL,
	"room_name" text NOT NULL,
	"state" text DEFAULT 'scheduled' NOT NULL,
	"target_langs" text[] NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"projector_key_hash" text NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"ended_reason" text,
	"summary" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback" (
	"id" text PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"lang" text NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_rating_range" CHECK ("feedback"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "glossary_term" (
	"id" text PRIMARY KEY NOT NULL,
	"tour_id" text NOT NULL,
	"term" text NOT NULL,
	"term_norm" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"translations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guide_profile" (
	"user_id" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"tip_url" text,
	"review_url" text,
	"plan" text DEFAULT 'guia' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_metric" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"lang" text NOT NULL,
	"from_ms" bigint NOT NULL,
	"to_ms" bigint NOT NULL,
	"lag_p50_ms" integer NOT NULL,
	"lag_p95_ms" integer NOT NULL,
	"lag_max_ms" integer NOT NULL,
	"queue_max_ms" integer NOT NULL,
	"speed_avg" double precision NOT NULL,
	"segments" integer NOT NULL,
	"dropped_segments" integer NOT NULL,
	"tts_seconds" double precision NOT NULL,
	"stt_seconds" double precision NOT NULL,
	"listeners_max" integer NOT NULL,
	"flags" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tour" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"source_lang" text DEFAULT 'es' NOT NULL,
	"target_langs" text[] NOT NULL,
	"voices" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"save_transcript" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transcript_segment" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"seq" integer NOT NULL,
	"lang" text NOT NULL,
	"text" text NOT NULL,
	"at_ms" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_month" (
	"user_id" text NOT NULL,
	"month" char(7) NOT NULL,
	"translation_minutes" numeric DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_month_user_id_month_pk" PRIMARY KEY("user_id","month")
);
--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "broadcast_session" ADD CONSTRAINT "broadcast_session_tour_id_tour_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."tour"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "broadcast_session" ADD CONSTRAINT "broadcast_session_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_session_id_broadcast_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."broadcast_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "glossary_term" ADD CONSTRAINT "glossary_term_tour_id_tour_id_fk" FOREIGN KEY ("tour_id") REFERENCES "public"."tour"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_profile" ADD CONSTRAINT "guide_profile_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_metric" ADD CONSTRAINT "session_metric_session_id_broadcast_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."broadcast_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour" ADD CONSTRAINT "tour_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_segment" ADD CONSTRAINT "transcript_segment_session_id_broadcast_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."broadcast_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_month" ADD CONSTRAINT "usage_month_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "broadcast_session_active_join_code_uq" ON "broadcast_session" USING btree ("join_code") WHERE "broadcast_session"."state" in ('scheduled', 'starting', 'live', 'paused');--> statement-breakpoint
CREATE INDEX "broadcast_session_tour_created_idx" ON "broadcast_session" USING btree ("tour_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "broadcast_session_join_code_idx" ON "broadcast_session" USING btree ("join_code","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "feedback_session_idx" ON "feedback" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_term_tour_norm_uq" ON "glossary_term" USING btree ("tour_id","term_norm");--> statement-breakpoint
CREATE INDEX "session_metric_session_lang_from_idx" ON "session_metric" USING btree ("session_id","lang","from_ms");--> statement-breakpoint
CREATE INDEX "tour_owner_status_idx" ON "tour" USING btree ("owner_id","status");--> statement-breakpoint
CREATE INDEX "transcript_segment_session_idx" ON "transcript_segment" USING btree ("session_id","lang","seq");--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");