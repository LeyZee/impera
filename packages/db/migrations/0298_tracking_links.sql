-- ADR 0177 § 6: the platform's tracking links of a creator account and their days, written by the hourly reading of
-- the statistics under the app role, one creator at a time (withTenantJob, app.job = 'daily_stats'), read by the owner
-- alone. The job never writes `placement`, the owner's choice.
CREATE TABLE "platform_tracking_link_days" (
	"platform" text NOT NULL,
	"platform_link_id" text NOT NULL,
	"creator_id" uuid NOT NULL,
	"day" date NOT NULL,
	"clicks" integer NOT NULL,
	"new_subscribers" integer NOT NULL,
	"revenue_incl_vat" integer NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "platform_tracking_link_days_pk" PRIMARY KEY("platform","platform_link_id","day"),
	CONSTRAINT "platform_tracking_link_days_platform_check" CHECK ("platform_tracking_link_days"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera')),
	CONSTRAINT "platform_tracking_link_days_counts_check" CHECK ("platform_tracking_link_days"."clicks" >= 0 and "platform_tracking_link_days"."new_subscribers" >= 0 and "platform_tracking_link_days"."revenue_incl_vat" >= 0)
);
--> statement-breakpoint
ALTER TABLE "platform_tracking_link_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_tracking_links" (
	"platform" text NOT NULL,
	"platform_link_id" text NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"name" text NOT NULL,
	"link_created_at" timestamp with time zone NOT NULL,
	"clicks" integer NOT NULL,
	"new_subscribers" integer NOT NULL,
	"paid_subscribers" integer NOT NULL,
	"revenue_incl_vat" integer NOT NULL,
	"placement" text,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "platform_tracking_links_pk" PRIMARY KEY("platform","platform_link_id"),
	CONSTRAINT "platform_tracking_links_link_creator_unique" UNIQUE("platform","platform_link_id","creator_id"),
	CONSTRAINT "platform_tracking_links_platform_check" CHECK ("platform_tracking_links"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera')),
	CONSTRAINT "platform_tracking_links_placement_check" CHECK ("platform_tracking_links"."placement" in ('instagram', 'tiktok', 'x', 'telegram', 'reddit', 'other')),
	CONSTRAINT "platform_tracking_links_counts_check" CHECK ("platform_tracking_links"."clicks" >= 0 and "platform_tracking_links"."new_subscribers" >= 0 and "platform_tracking_links"."paid_subscribers" >= 0 and "platform_tracking_links"."revenue_incl_vat" >= 0)
);
--> statement-breakpoint
ALTER TABLE "platform_tracking_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_tracking_link_days" ADD CONSTRAINT "platform_tracking_link_days_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_tracking_link_days" ADD CONSTRAINT "platform_tracking_link_days_link_fk" FOREIGN KEY ("platform","platform_link_id","creator_id") REFERENCES "public"."platform_tracking_links"("platform","platform_link_id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_tracking_links" ADD CONSTRAINT "platform_tracking_links_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_tracking_links" ADD CONSTRAINT "platform_tracking_links_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_tracking_link_days_creator_day_idx" ON "platform_tracking_link_days" USING btree ("creator_id","day");--> statement-breakpoint
CREATE INDEX "platform_tracking_links_creator_idx" ON "platform_tracking_links" USING btree ("creator_id");--> statement-breakpoint
CREATE POLICY "tracking_link_days_read" ON "platform_tracking_link_days" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "platform_tracking_link_days"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "job_read" ON "platform_tracking_link_days" AS PERMISSIVE FOR SELECT TO public USING ("platform_tracking_link_days"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "job_insert" ON "platform_tracking_link_days" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("platform_tracking_link_days"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "job_update" ON "platform_tracking_link_days" AS PERMISSIVE FOR UPDATE TO public USING ("platform_tracking_link_days"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats') WITH CHECK ("platform_tracking_link_days"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "tracking_links_read" ON "platform_tracking_links" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "job_read" ON "platform_tracking_links" AS PERMISSIVE FOR SELECT TO public USING ("platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "job_insert" ON "platform_tracking_links" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "job_update" ON "platform_tracking_links" AS PERMISSIVE FOR UPDATE TO public USING ("platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats') WITH CHECK ("platform_tracking_links"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
ALTER TABLE "platform_tracking_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_tracking_link_days" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Where the default privileges of init.sql already gave every right (the dev database): none but those below.
REVOKE UPDATE, DELETE ON "platform_tracking_links", "platform_tracking_link_days" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "platform_tracking_links", "platform_tracking_link_days" TO nirvana_app;--> statement-breakpoint
-- The upsert writes a link's name and totals, or a day's counters, over the last reading; never its keys, its creator
-- nor its place.
GRANT UPDATE ("name", "clicks", "new_subscribers", "paid_subscribers", "revenue_incl_vat", "read_at") ON "platform_tracking_links" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("clicks", "new_subscribers", "revenue_incl_vat", "read_at") ON "platform_tracking_link_days" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "platform_tracking_links", "platform_tracking_link_days" TO impera_service;
