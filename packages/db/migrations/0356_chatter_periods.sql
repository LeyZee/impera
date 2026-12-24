-- ADR 0092, avenant du 24/12/2026: what the platform counted of each member of its team over 7 and 30 days and the
-- same length before (never an amount nor a fan). Creator by creator, written by the hourly reading under the app role
-- (withTenantJob, daily_stats); every creator together, written with the reading's cursor through withAdmin alone. Read
-- by the owner, a manager for the creators of his list, and the member himself. Two new tables, four nullable or
-- defaulted columns on the cursor and one on the settings, no data touched.
CREATE TABLE "platform_chatter_account_periods" (
	"platform" text NOT NULL,
	"platform_chatter_id" text NOT NULL,
	"days" integer NOT NULL,
	"before" boolean NOT NULL,
	"to_day" date NOT NULL,
	"fans_contacted" integer,
	"fans_buyers" integer,
	"ppv_sent" integer,
	"ppv_purchased" integer,
	"messages_sent" integer,
	"script_messages_sent" integer,
	"platform_account_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	CONSTRAINT "platform_chatter_account_periods_pk" PRIMARY KEY("platform_account_id","platform_chatter_id","days","before"),
	CONSTRAINT "platform_chatter_account_periods_platform_check" CHECK ("platform_chatter_account_periods"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera')),
	CONSTRAINT "platform_chatter_account_periods_days_check" CHECK ("platform_chatter_account_periods"."days" in (7, 30))
);
--> statement-breakpoint
ALTER TABLE "platform_chatter_account_periods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_chatter_account_periods" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "platform_chatter_account_periods" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "platform_chatter_account_periods" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("to_day", "fans_contacted", "fans_buyers", "ppv_sent", "ppv_purchased", "messages_sent", "script_messages_sent") ON "platform_chatter_account_periods" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "platform_chatter_account_periods" TO impera_service;--> statement-breakpoint
CREATE TABLE "platform_chatter_periods" (
	"platform" text NOT NULL,
	"platform_chatter_id" text NOT NULL,
	"days" integer NOT NULL,
	"before" boolean NOT NULL,
	"to_day" date NOT NULL,
	"fans_contacted" integer,
	"fans_buyers" integer,
	"ppv_sent" integer,
	"ppv_purchased" integer,
	"messages_sent" integer,
	"script_messages_sent" integer,
	"reply_seconds" integer,
	"replies_under_5_min_pct" integer,
	"replies_measured" integer,
	"creator_ids" uuid[] NOT NULL,
	"outside_agency" boolean NOT NULL,
	CONSTRAINT "platform_chatter_periods_pk" PRIMARY KEY("platform","platform_chatter_id","days","before"),
	CONSTRAINT "platform_chatter_periods_platform_check" CHECK ("platform_chatter_periods"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera')),
	CONSTRAINT "platform_chatter_periods_days_check" CHECK ("platform_chatter_periods"."days" in (7, 30))
);
--> statement-breakpoint
ALTER TABLE "platform_chatter_periods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_chatter_periods" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "platform_chatter_periods" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT ON "platform_chatter_periods" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "platform_chatter_periods" TO impera_service;--> statement-breakpoint
ALTER TABLE "sales_feed_cursors" ADD COLUMN "chatter_periods_to" date;--> statement-breakpoint
ALTER TABLE "sales_feed_cursors" ADD COLUMN "chatter_periods_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales_feed_cursors" ADD COLUMN "chatter_periods_complete" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_feed_cursors" ADD COLUMN "chatter_periods_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "scheduling_settings" ADD COLUMN "chatter_work_min_count" integer;--> statement-breakpoint
ALTER TABLE "platform_chatter_account_periods" ADD CONSTRAINT "platform_chatter_account_periods_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_chatter_account_periods" ADD CONSTRAINT "platform_chatter_account_periods_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_chatter_account_periods_creator_idx" ON "platform_chatter_account_periods" USING btree ("creator_id");--> statement-breakpoint
ALTER TABLE "scheduling_settings" ADD CONSTRAINT "scheduling_settings_chatter_work_check" CHECK ("scheduling_settings"."chatter_work_min_count" is null or "scheduling_settings"."chatter_work_min_count" between 1 and 10000);--> statement-breakpoint
CREATE POLICY "chatter_periods_read" ON "platform_chatter_account_periods" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and (nullif(current_setting('app.team_scope', true), '') = 'owner' or exists (select 1 from sales_feed_chatters l join team_members m on m.id = l.member_id where l.platform = "platform_chatter_account_periods"."platform" and l.platform_chatter_id = "platform_chatter_account_periods"."platform_chatter_id" and m.user_id = nullif(current_setting('app.user_id', true), '')) or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "platform_chatter_account_periods"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "job_read" ON "platform_chatter_account_periods" AS PERMISSIVE FOR SELECT TO public USING ("platform_chatter_account_periods"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "job_insert" ON "platform_chatter_account_periods" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("platform_chatter_account_periods"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "job_update" ON "platform_chatter_account_periods" AS PERMISSIVE FOR UPDATE TO public USING ("platform_chatter_account_periods"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats') WITH CHECK ("platform_chatter_account_periods"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'daily_stats');--> statement-breakpoint
CREATE POLICY "chatter_periods_read" ON "platform_chatter_periods" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and (nullif(current_setting('app.team_scope', true), '') = 'owner' or exists (select 1 from sales_feed_chatters l join team_members m on m.id = l.member_id where l.platform = "platform_chatter_periods"."platform" and l.platform_chatter_id = "platform_chatter_periods"."platform_chatter_id" and m.user_id = nullif(current_setting('app.user_id', true), '')) or (nullif(current_setting('app.team_scope', true), '') = 'agency' and not "platform_chatter_periods"."outside_agency" and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "platform_chatter_periods"."creator_ids" <@ u.creator_ids))));