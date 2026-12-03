-- Audit du 03/12 (systèmes cœur). Her rhythm: one setting per creator the owner enters, read by her coffre, her week
-- and her day; never a value of the public code (CLAUDE.md, rule 8 bis). Her week asks her Instagram too (posts,
-- Reels, photos of her days for her stories). And the owner's threshold of the sales to decide: above it, he alone
-- decides a sale; null, it is off. Number 0301 given by Bilan (03/12), idx and prevId set again at the final sync.
CREATE TABLE "creator_rhythms" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"rhythm" jsonb,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creator_rhythms_rhythm_check" CHECK ("creator_rhythms"."rhythm" is null or jsonb_typeof("creator_rhythms"."rhythm") = 'object')
);
--> statement-breakpoint
ALTER TABLE "creator_rhythms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_rhythms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave. Never deleted: turned off, her rhythm is null.
REVOKE ALL ON "creator_rhythms" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "creator_rhythms" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "creator_rhythms" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("rhythm", "updated_by", "updated_at") ON "creator_rhythms" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "creator_rhythms" TO impera_service;--> statement-breakpoint
ALTER TABLE "creator_shoot_items" DROP CONSTRAINT "creator_shoot_items_need_check";--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD COLUMN "sale_owner_above_minor" integer;--> statement-breakpoint
-- The owner's threshold, written like his other settings (the policies keep it to him).
GRANT UPDATE ("sale_owner_above_minor") ON "payroll_settings" TO nirvana_app;--> statement-breakpoint
ALTER TABLE "creator_rhythms" ADD CONSTRAINT "creator_rhythms_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_rhythms" ADD CONSTRAINT "creator_rhythms_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_shoot_items" ADD CONSTRAINT "creator_shoot_items_need_check" CHECK ("creator_shoot_items"."need" in ('script', 'feed_shoot', 'feed_video', 'mass_dm', 'idea', 'reveal_story', 'instagram_post', 'instagram_reel', 'instagram_story'));--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_sale_owner_above_check" CHECK ("payroll_settings"."sale_owner_above_minor" is null or "payroll_settings"."sale_owner_above_minor" between 0 and 5000000);--> statement-breakpoint
CREATE POLICY "team_read" ON "creator_rhythms" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') in ('owner', 'agency') and "creator_rhythms"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_read" ON "creator_rhythms" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "creator_rhythms"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "owner_insert" ON "creator_rhythms" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_rhythms"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_rhythms"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "creator_rhythms" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_rhythms"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "creator_rhythms"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "creator_rhythms"."updated_by" = nullif(current_setting('app.user_id', true), ''));
