-- « D'où viennent les fans » (ADR 0206): what the owner notes by hand beside a creator's tracking links (his hours by
-- source, his boosts, his minimum, her last public post, her rank in Discover), the place he gives a link, and where
-- her redirect links lead, read by the hourly job. The owner alone reads and writes his notes, in her creator
-- (owner_only, forced); the service role reads nothing (named in CLOSED). Number provisional, given by Bilan at the
-- merge.
CREATE TABLE "fan_boosts" (
	"creator_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"kind" text NOT NULL,
	"day" date NOT NULL,
	"paid_minor" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fan_boosts_pk" PRIMARY KEY("creator_id","id"),
	CONSTRAINT "fan_boosts_kind_check" CHECK ("fan_boosts"."kind" in ('feed', 'discover', 'stories')),
	CONSTRAINT "fan_boosts_paid_check" CHECK ("fan_boosts"."paid_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "fan_boosts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fan_source_hours" (
	"creator_id" uuid NOT NULL,
	"source" text NOT NULL,
	"minutes_per_week" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fan_source_hours_pk" PRIMARY KEY("creator_id","source"),
	CONSTRAINT "fan_source_hours_source_check" CHECK ("fan_source_hours"."source" in ('instagram', 'tiktok', 'x', 'telegram', 'reddit', 'other')),
	CONSTRAINT "fan_source_hours_minutes_check" CHECK ("fan_source_hours"."minutes_per_week" between 1 and 10080)
);
--> statement-breakpoint
ALTER TABLE "fan_source_hours" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fan_source_settings" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"minimum_fans" integer,
	"last_public_post_on" date,
	"discover_rank" integer,
	"discover_rank_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fan_source_settings_minimum_check" CHECK ("fan_source_settings"."minimum_fans" > 0),
	CONSTRAINT "fan_source_settings_rank_check" CHECK ("fan_source_settings"."discover_rank" > 0),
	CONSTRAINT "fan_source_settings_rank_day_check" CHECK (("fan_source_settings"."discover_rank" is null) = ("fan_source_settings"."discover_rank_on" is null))
);
--> statement-breakpoint
ALTER TABLE "fan_source_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_tracking_links" ADD COLUMN "url" text;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD COLUMN "direct" boolean;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD COLUMN "fed" boolean;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD COLUMN "relays" boolean;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD COLUMN "leads_to" text;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD COLUMN "tracking_platform" text;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD COLUMN "tracking_link_id" text;--> statement-breakpoint
ALTER TABLE "fan_boosts" ADD CONSTRAINT "fan_boosts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_source_hours" ADD CONSTRAINT "fan_source_hours_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_source_settings" ADD CONSTRAINT "fan_source_settings_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD CONSTRAINT "redirect_links_tracking_link_fk" FOREIGN KEY ("tracking_platform","tracking_link_id","creator_id") REFERENCES "public"."platform_tracking_links"("platform","platform_link_id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redirect_links" ADD CONSTRAINT "redirect_links_leads_to_check" CHECK ("redirect_links"."leads_to" in ('tracking_link', 'several', 'telegram', 'unknown'));--> statement-breakpoint
ALTER TABLE "redirect_links" ADD CONSTRAINT "redirect_links_tracking_check" CHECK (("redirect_links"."tracking_platform" is not null) = ("redirect_links"."leads_to" is not distinct from 'tracking_link') and ("redirect_links"."tracking_platform" is null) = ("redirect_links"."tracking_link_id" is null));--> statement-breakpoint
CREATE POLICY "link_hours_job_read" ON "platform_tracking_links" AS PERMISSIVE FOR SELECT TO public USING ("platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'link_hours');--> statement-breakpoint
CREATE POLICY "owner_place" ON "platform_tracking_links" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "job_trail" ON "redirect_links" AS PERMISSIVE FOR UPDATE TO public USING ("redirect_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'link_hours') WITH CHECK ("redirect_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'link_hours');--> statement-breakpoint
CREATE POLICY "owner_only" ON "fan_boosts" AS PERMISSIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "fan_boosts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "fan_boosts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_only" ON "fan_source_hours" AS PERMISSIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "fan_source_hours"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "fan_source_hours"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_only" ON "fan_source_settings" AS PERMISSIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "fan_source_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "fan_source_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
ALTER TABLE "fan_boosts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fan_source_hours" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fan_source_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_boosts", "fan_source_hours", "fan_source_settings" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "fan_source_hours", "fan_source_settings" TO nirvana_app;--> statement-breakpoint
-- A boost noted by mistake is taken back.
GRANT SELECT, INSERT, UPDATE, DELETE ON "fan_boosts" TO nirvana_app;--> statement-breakpoint
-- The place of a link, the one column 0299 left closed.
GRANT UPDATE ("placement") ON "platform_tracking_links" TO nirvana_app;--> statement-breakpoint
-- The address the platform gives, rewritten with the other totals.
GRANT UPDATE ("url") ON "platform_tracking_links" TO nirvana_app;--> statement-breakpoint
-- Where a redirect link leads, written by the hourly job (job_trail).
GRANT UPDATE ("direct", "fed", "relays", "leads_to", "tracking_platform", "tracking_link_id") ON "redirect_links" TO nirvana_app;
