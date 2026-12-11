-- ADR 0194 § 2 (le bilan de la semaine du propriétaire): his settings and his priorities, the owner's alone (withMember), closed to her account and to the service role, never deleted.
CREATE TABLE "owner_weekly_priorities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"week" date NOT NULL,
	"position" integer,
	"text" text NOT NULL,
	"outcome" text,
	"created_by" text NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "owner_weekly_priorities_week_check" CHECK (extract(isodow from "owner_weekly_priorities"."week") = 1),
	CONSTRAINT "owner_weekly_priorities_position_check" CHECK ("owner_weekly_priorities"."position" is null or "owner_weekly_priorities"."position" between 1 and 10),
	CONSTRAINT "owner_weekly_priorities_text_check" CHECK (char_length("owner_weekly_priorities"."text") between 1 and 200),
	CONSTRAINT "owner_weekly_priorities_outcome_check" CHECK ("owner_weekly_priorities"."outcome" in ('done', 'not_done')),
	CONSTRAINT "owner_weekly_priorities_answer_check" CHECK (("owner_weekly_priorities"."outcome" is null) = ("owner_weekly_priorities"."answered_at" is null))
);
--> statement-breakpoint
ALTER TABLE "owner_weekly_priorities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "owner_weekly_review_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"settings" jsonb NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_weekly_review_settings_singleton_check" CHECK ("owner_weekly_review_settings"."singleton"),
	CONSTRAINT "owner_weekly_review_settings_settings_check" CHECK (jsonb_typeof("owner_weekly_review_settings"."settings") = 'object')
);
--> statement-breakpoint
ALTER TABLE "owner_weekly_review_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "owner_weekly_priorities" ADD CONSTRAINT "owner_weekly_priorities_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_weekly_priorities" ADD CONSTRAINT "owner_weekly_priorities_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "owner_weekly_review_settings" ADD CONSTRAINT "owner_weekly_review_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "owner_weekly_priorities_position_unique" ON "owner_weekly_priorities" USING btree ("week","position") WHERE "owner_weekly_priorities"."position" is not null;--> statement-breakpoint
CREATE POLICY "owner_read" ON "owner_weekly_priorities" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "owner_weekly_priorities" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "owner_weekly_priorities"."created_by" = nullif(current_setting('app.user_id', true), '') and "owner_weekly_priorities"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "owner_weekly_priorities" AS PERMISSIVE FOR UPDATE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "owner_weekly_priorities"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "creator_closed" ON "owner_weekly_priorities" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "owner_read" ON "owner_weekly_review_settings" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "owner_weekly_review_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "owner_weekly_review_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "owner_weekly_review_settings" AS PERMISSIVE FOR UPDATE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "owner_weekly_review_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "creator_closed" ON "owner_weekly_review_settings" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');;--> statement-breakpoint
ALTER TABLE "owner_weekly_priorities" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "owner_weekly_review_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "owner_weekly_priorities" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "owner_weekly_priorities" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "owner_weekly_review_settings" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "owner_weekly_review_settings" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "owner_weekly_priorities" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("position", "text", "outcome", "answered_at", "updated_by", "updated_at") ON "owner_weekly_priorities" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "owner_weekly_review_settings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("settings", "updated_by", "updated_at") ON "owner_weekly_review_settings" TO nirvana_app;
