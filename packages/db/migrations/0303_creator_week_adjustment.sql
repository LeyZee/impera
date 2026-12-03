-- Onglet « Tournage » (03/12): one week of her to-do changed for that week only, by the owner. Read by her team and
-- the week's job, never by her. Number 0303 given by Bilan (03/12); idx and prevId set again once #1117 (0302) merges.
CREATE TABLE "creator_week_adjustments" (
	"creator_id" uuid NOT NULL,
	"week" date NOT NULL,
	"adjustment" jsonb,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_week_adjustments_creator_id_week_pk" PRIMARY KEY("creator_id","week"),
	CONSTRAINT "creator_week_adjustments_week_check" CHECK (extract(isodow from "creator_week_adjustments"."week") = 1),
	CONSTRAINT "creator_week_adjustments_adjustment_check" CHECK ("creator_week_adjustments"."adjustment" is null or jsonb_typeof("creator_week_adjustments"."adjustment") = 'object')
);
--> statement-breakpoint
ALTER TABLE "creator_week_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_week_adjustments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave. Never deleted: back to her rhythm, its adjustment is null.
REVOKE ALL ON "creator_week_adjustments" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_week_adjustments" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_week_adjustments" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("adjustment", "updated_by", "updated_at") ON "creator_week_adjustments" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "creator_week_adjustments" TO impera_service;--> statement-breakpoint
ALTER TABLE "creator_week_adjustments" ADD CONSTRAINT "creator_week_adjustments_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_week_adjustments" ADD CONSTRAINT "creator_week_adjustments_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_week_adjustments" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') in ('owner', 'agency') and "creator_week_adjustments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_insert" ON "creator_week_adjustments" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_week_adjustments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_week_adjustments"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "creator_week_adjustments" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_week_adjustments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_week_adjustments"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_week_adjustments"."updated_by" = nullif(current_setting('app.user_id', true), ''));
