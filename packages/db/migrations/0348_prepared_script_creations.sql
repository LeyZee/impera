-- « Créer dans Reveal » (ADR 0161 § 13): one row per creation of a script at the platform with the agency's key, with
-- what was sent and the platform's ids it gave back. Additive; the unique key below is the target of its foreign key.
ALTER TABLE "prepared_scripts" ADD CONSTRAINT "prepared_scripts_id_creator_unique" UNIQUE("id","creator_id");--> statement-breakpoint
CREATE TABLE "prepared_script_creations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"prepared_script_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"status" text DEFAULT 'asked' NOT NULL,
	"content" jsonb NOT NULL,
	"revision" integer NOT NULL,
	"attempt" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"problem" text,
	"problem_at" timestamp with time zone,
	"next_try_at" timestamp with time zone DEFAULT now() NOT NULL,
	"refused_step" smallint,
	"refusal_code" text,
	"refs" jsonb,
	"asked_by" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_on_platform_at" timestamp with time zone,
	"activated_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	CONSTRAINT "prepared_script_creations_status_check" CHECK ("prepared_script_creations"."status" in ('asked', 'created', 'refused', 'blocked', 'stopped', 'retiring', 'removed')),
	CONSTRAINT "prepared_script_creations_problem_check" CHECK ("prepared_script_creations"."problem" in ('unconfirmed', 'unreachable', 'missing_access', 'unauthorized', 'unclear')),
	CONSTRAINT "prepared_script_creations_problem_since_check" CHECK (("prepared_script_creations"."problem" is null) = ("prepared_script_creations"."problem_at" is null)),
	CONSTRAINT "prepared_script_creations_numbers_check" CHECK ("prepared_script_creations"."revision" >= 1 and "prepared_script_creations"."attempt" >= 0),
	CONSTRAINT "prepared_script_creations_step_check" CHECK ("prepared_script_creations"."refused_step" >= 0),
	CONSTRAINT "prepared_script_creations_content_check" CHECK (jsonb_typeof("prepared_script_creations"."content") = 'object' and jsonb_typeof("prepared_script_creations"."content"->'steps') = 'array'),
	CONSTRAINT "prepared_script_creations_refs_check" CHECK (("prepared_script_creations"."status" in ('created', 'retiring', 'removed')) = ("prepared_script_creations"."refs" is not null and "prepared_script_creations"."created_on_platform_at" is not null)
        and ("prepared_script_creations"."refs" is null or jsonb_typeof("prepared_script_creations"."refs") = 'object')),
	CONSTRAINT "prepared_script_creations_end_check" CHECK (("prepared_script_creations"."status" in ('retiring', 'removed')) = ("prepared_script_creations"."retired_at" is not null)
        and ("prepared_script_creations"."status" = 'removed') = ("prepared_script_creations"."removed_at" is not null)
        and ("prepared_script_creations"."status" = 'refused') = ("prepared_script_creations"."refusal_code" is not null))
);
--> statement-breakpoint
ALTER TABLE "prepared_script_creations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "prepared_script_creations" ADD CONSTRAINT "prepared_script_creations_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prepared_script_creations" ADD CONSTRAINT "prepared_script_creations_asked_by_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prepared_script_creations" ADD CONSTRAINT "prepared_script_creations_script_creator_fk" FOREIGN KEY ("prepared_script_id","creator_id") REFERENCES "public"."prepared_scripts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prepared_script_creations" ADD CONSTRAINT "prepared_script_creations_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prepared_script_creations_script_idx" ON "prepared_script_creations" USING btree ("prepared_script_id","asked_at");--> statement-breakpoint
CREATE INDEX "prepared_script_creations_account_idx" ON "prepared_script_creations" USING btree ("platform_account_id");--> statement-breakpoint
CREATE INDEX "prepared_script_creations_creator_idx" ON "prepared_script_creations" USING btree ("creator_id");--> statement-breakpoint
CREATE UNIQUE INDEX "prepared_script_creations_asked_unique" ON "prepared_script_creations" USING btree ("prepared_script_id") WHERE "prepared_script_creations"."status" = 'asked';--> statement-breakpoint
CREATE UNIQUE INDEX "prepared_script_creations_created_unique" ON "prepared_script_creations" USING btree ("prepared_script_id") WHERE "prepared_script_creations"."status" = 'created';--> statement-breakpoint
CREATE INDEX "prepared_script_creations_due_idx" ON "prepared_script_creations" USING btree ("next_try_at") WHERE "prepared_script_creations"."status" in ('asked', 'retiring');--> statement-breakpoint
CREATE POLICY "team_read" ON "prepared_script_creations" AS PERMISSIVE FOR SELECT TO public USING ("prepared_script_creations"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') in ('owner', 'agency'));--> statement-breakpoint
CREATE POLICY "team_ask" ON "prepared_script_creations" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("prepared_script_creations"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') in ('owner', 'agency') and "prepared_script_creations"."asked_by" = nullif(current_setting('app.user_id', true), '') and "prepared_script_creations"."status" = 'asked');--> statement-breakpoint
CREATE POLICY "team_update" ON "prepared_script_creations" AS PERMISSIVE FOR UPDATE TO public USING ("prepared_script_creations"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') in ('owner', 'agency') and "prepared_script_creations"."status" in ('asked', 'created')) WITH CHECK ("prepared_script_creations"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') in ('owner', 'agency') and "prepared_script_creations"."status" in ('asked', 'stopped', 'created', 'retiring'));--> statement-breakpoint
CREATE POLICY "creator_closed" ON "prepared_script_creations" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
ALTER TABLE "prepared_script_creations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave. A person asks, and moves four columns: he activates, stops, asks
-- for a try now, takes back. What the platform answered (ids, refusal, dates) is written by the service role only.
REVOKE ALL ON "prepared_script_creations" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "prepared_script_creations" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("status", "activated_at", "retired_at", "next_try_at") ON "prepared_script_creations" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, UPDATE ON "prepared_script_creations" TO impera_service;
