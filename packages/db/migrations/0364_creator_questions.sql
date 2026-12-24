-- « Demander à la modèle » (Charles, 24/12, ADR 0207): additive. What her team asks her once per subject, the fans it
-- was asked for, each use of an answer, the owner's settings and her moments. Nothing is ever deleted.
CREATE TABLE "creator_question_asks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"question_id" uuid NOT NULL,
	"conversation_id" uuid,
	"creator_id" uuid NOT NULL,
	"asked_by" text NOT NULL,
	"asked_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"said_at" timestamp with time zone,
	"said_by" text,
	CONSTRAINT "creator_question_asks_said_check" CHECK (("creator_question_asks"."said_at" is null) = ("creator_question_asks"."said_by" is null))
);
--> statement-breakpoint
ALTER TABLE "creator_question_asks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "creator_question_moments" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"moments" integer[] NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_question_moments_range_check" CHECK (cardinality("creator_question_moments"."moments") <= 3 and 0 <= all("creator_question_moments"."moments") and 1439 >= all("creator_question_moments"."moments"))
);
--> statement-breakpoint
ALTER TABLE "creator_question_moments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "creator_question_settings" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"daily_max" integer,
	"late_after_hours" integer,
	"waiting_phrases" text[] DEFAULT '{}'::text[] NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_question_settings_range_check" CHECK ("creator_question_settings"."daily_max" between 1 and 20 and "creator_question_settings"."late_after_hours" between 1 and 168 and cardinality("creator_question_settings"."waiting_phrases") <= 5)
);
--> statement-breakpoint
ALTER TABLE "creator_question_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "creator_question_uses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"used_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creator_question_uses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "creator_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"question" text NOT NULL,
	"state" text DEFAULT 'waiting' NOT NULL,
	"herself" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sheet_says" text,
	"later_until" timestamp with time zone,
	"answer" text,
	"audience" text,
	"lasts" text,
	"valid_until" timestamp with time zone,
	"answered_by" text,
	"answered_at" timestamp with time zone,
	"corrects_sheet" boolean DEFAULT false NOT NULL,
	"settled_at" timestamp with time zone,
	"late_told_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_questions_state_check" CHECK ("creator_questions"."state" in ('waiting', 'answered', 'refused', 'withdrawn', 'ended')),
	CONSTRAINT "creator_questions_audience_check" CHECK ("creator_questions"."audience" in ('fans', 'team')),
	CONSTRAINT "creator_questions_lasts_check" CHECK ("creator_questions"."lasts" in ('always', 'week')),
	CONSTRAINT "creator_questions_text_check" CHECK (char_length("creator_questions"."question") between 1 and 140 and char_length("creator_questions"."subject") between 1 and 140 and char_length("creator_questions"."answer") between 1 and 300 and char_length("creator_questions"."sheet_says") between 1 and 200),
	CONSTRAINT "creator_questions_answered_check" CHECK (("creator_questions"."answer" is null) = ("creator_questions"."audience" is null) and ("creator_questions"."answer" is null) = ("creator_questions"."lasts" is null) and ("creator_questions"."state" <> 'answered' or "creator_questions"."answer" is not null) and ("creator_questions"."state" not in ('answered', 'refused') or ("creator_questions"."answered_by" is not null and "creator_questions"."answered_at" is not null))),
	CONSTRAINT "creator_questions_week_check" CHECK (("creator_questions"."valid_until" is not null) = ("creator_questions"."lasts" is not distinct from 'week'))
);
--> statement-breakpoint
ALTER TABLE "creator_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_question_asks" ADD CONSTRAINT "creator_question_asks_question_id_creator_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."creator_questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_asks" ADD CONSTRAINT "creator_question_asks_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_asks" ADD CONSTRAINT "creator_question_asks_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_asks" ADD CONSTRAINT "creator_question_asks_asked_by_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_asks" ADD CONSTRAINT "creator_question_asks_said_by_user_id_fk" FOREIGN KEY ("said_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_moments" ADD CONSTRAINT "creator_question_moments_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_moments" ADD CONSTRAINT "creator_question_moments_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_settings" ADD CONSTRAINT "creator_question_settings_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_settings" ADD CONSTRAINT "creator_question_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_uses" ADD CONSTRAINT "creator_question_uses_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_uses" ADD CONSTRAINT "creator_question_uses_question_id_creator_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."creator_questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_question_uses" ADD CONSTRAINT "creator_question_uses_used_by_user_id_fk" FOREIGN KEY ("used_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_questions" ADD CONSTRAINT "creator_questions_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_questions" ADD CONSTRAINT "creator_questions_answered_by_user_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_question_asks_fan_unique" ON "creator_question_asks" USING btree ("question_id","conversation_id") WHERE "creator_question_asks"."conversation_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "creator_question_asks_everybody_unique" ON "creator_question_asks" USING btree ("question_id","asked_by") WHERE "creator_question_asks"."conversation_id" is null;--> statement-breakpoint
CREATE INDEX "creator_question_asks_creator_idx" ON "creator_question_asks" USING btree ("creator_id","conversation_id");--> statement-breakpoint
CREATE INDEX "creator_question_uses_creator_idx" ON "creator_question_uses" USING btree ("creator_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "creator_questions_subject_live_unique" ON "creator_questions" USING btree ("creator_id","subject") WHERE "creator_questions"."state" in ('waiting', 'answered', 'refused');--> statement-breakpoint
CREATE INDEX "creator_questions_creator_state_idx" ON "creator_questions" USING btree ("creator_id","state","created_at");--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_question_asks" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_asks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_ask" ON "creator_question_asks" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_asks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_asks"."asked_by" = nullif(current_setting('app.user_id', true), '') and "creator_question_asks"."said_at" is null);--> statement-breakpoint
CREATE POLICY "team_said" ON "creator_question_asks" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_asks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_asks"."said_at" is null) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_asks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_asks"."said_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "tick_read" ON "creator_question_asks" AS PERMISSIVE FOR SELECT TO public USING ("creator_question_asks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'creator_questions');--> statement-breakpoint
CREATE POLICY "hers_read" ON "creator_question_moments" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "creator_question_moments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "hers_insert" ON "creator_question_moments" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) = 'creator' and "creator_question_moments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_moments"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "hers_update" ON "creator_question_moments" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) = 'creator' and "creator_question_moments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK (current_setting('app.account_role', true) = 'creator' and "creator_question_moments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_moments"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_question_moments" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_moments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tick_read" ON "creator_question_moments" AS PERMISSIVE FOR SELECT TO public USING ("creator_question_moments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'creator_questions');--> statement-breakpoint
CREATE POLICY "hers_read" ON "creator_question_settings" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "creator_question_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_question_settings" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_insert" ON "creator_question_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_question_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "creator_question_settings" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_question_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_question_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "tick_read" ON "creator_question_settings" AS PERMISSIVE FOR SELECT TO public USING ("creator_question_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'creator_questions');--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_question_uses" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_uses"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_use" ON "creator_question_uses" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_question_uses"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_question_uses"."used_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "hers_read" ON "creator_questions" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "hers_say" ON "creator_questions" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) = 'creator' and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_questions"."herself" and "creator_questions"."answered_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "hers_answer" ON "creator_questions" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) = 'creator' and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_questions"."state" in ('waiting', 'answered', 'refused')) WITH CHECK (current_setting('app.account_role', true) = 'creator' and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and ("creator_questions"."answered_by" is null or "creator_questions"."answered_by" = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_questions" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_ask" ON "creator_questions" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and not "creator_questions"."herself" and "creator_questions"."state" = 'waiting' and "creator_questions"."answer" is null);--> statement-breakpoint
CREATE POLICY "team_withdraw" ON "creator_questions" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and exists (select 1 from creator_question_asks a where a.question_id = "creator_questions"."id" and a.asked_by = nullif(current_setting('app.user_id', true), '')) and not exists (select 1 from creator_question_asks a where a.question_id = "creator_questions"."id" and a.asked_by <> nullif(current_setting('app.user_id', true), '')) and "creator_questions"."state" = 'waiting') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and exists (select 1 from creator_question_asks a where a.question_id = "creator_questions"."id" and a.asked_by = nullif(current_setting('app.user_id', true), '')) and not exists (select 1 from creator_question_asks a where a.question_id = "creator_questions"."id" and a.asked_by <> nullif(current_setting('app.user_id', true), '')) and "creator_questions"."state" = 'withdrawn' and "creator_questions"."answer" is null);--> statement-breakpoint
CREATE POLICY "team_end" ON "creator_questions" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_questions"."state" = 'answered' and "creator_questions"."valid_until" <= now()) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.user_id', true), '') is not null and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_questions"."state" = 'ended' and "creator_questions"."valid_until" <= now());--> statement-breakpoint
CREATE POLICY "owner_answer" ON "creator_questions" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_questions"."state" in ('waiting', 'answered')) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "tick_read" ON "creator_questions" AS PERMISSIVE FOR SELECT TO public USING ("creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'creator_questions');--> statement-breakpoint
CREATE POLICY "tick_late" ON "creator_questions" AS PERMISSIVE FOR UPDATE TO public USING ("creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'creator_questions' and "creator_questions"."state" = 'waiting' and "creator_questions"."late_told_at" is null) WITH CHECK ("creator_questions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'creator_questions' and "creator_questions"."state" = 'waiting' and "creator_questions"."late_told_at" is not null);--> statement-breakpoint
ALTER TABLE "creator_questions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_question_asks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_question_uses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_question_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_question_moments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave.
REVOKE ALL ON "creator_questions" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_question_asks" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_question_uses" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_question_settings" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_question_moments" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_questions" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "creator_question_asks" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "creator_question_uses" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "creator_question_settings" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "creator_question_moments" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_questions" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_question_asks" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_question_uses" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_question_settings" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_question_moments" TO nirvana_app;--> statement-breakpoint
-- The words asked and what her sheet said never change.
GRANT UPDATE ("state", "later_until", "answer", "audience", "lasts", "valid_until", "answered_by", "answered_at", "corrects_sheet", "settled_at", "late_told_at", "updated_at") ON "creator_questions" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("said_at", "said_by") ON "creator_question_asks" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("daily_max", "late_after_hours", "waiting_phrases", "updated_by", "updated_at") ON "creator_question_settings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("moments", "updated_by", "updated_at") ON "creator_question_moments" TO nirvana_app;--> statement-breakpoint
-- She never learns who asks nor which fan (ADR 0207): the asks and the uses are closed to her account, and these two
-- functions give her a number and nothing else. SECURITY DEFINER, run as the owner of the tables (the migration role,
-- BYPASSRLS, ADR 0005): each applies the boundary itself, from the account and the creator the transaction names, never
-- from a value the caller passes. `search_path` is pinned and every name qualified. Any other account counts nothing.
CREATE FUNCTION public.creator_question_fans(question uuid)
RETURNS integer
LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT count(a.conversation_id)::integer
  FROM public.creator_question_asks AS a
  WHERE a.question_id = question
    AND current_setting('app.account_role', true) = 'creator'
    AND a.creator_id = nullif(current_setting('app.creator_id', true), '')::uuid
$$;
--> statement-breakpoint
CREATE FUNCTION public.creator_question_served(since timestamptz)
RETURNS integer
LANGUAGE sql STABLE STRICT SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT count(*)::integer
  FROM public.creator_question_uses AS u
  WHERE u.created_at >= since
    AND current_setting('app.account_role', true) = 'creator'
    AND u.creator_id = nullif(current_setting('app.creator_id', true), '')::uuid
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.creator_question_fans(uuid) FROM PUBLIC, impera_service;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.creator_question_served(timestamptz) FROM PUBLIC, impera_service;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.creator_question_fans(uuid) TO nirvana_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.creator_question_served(timestamptz) TO nirvana_app;
