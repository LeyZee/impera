-- « Avec qui elle parle » (Charles, « ok maquette » du 24/12/2026, ADR 0209): the lists she keeps on her platform, who is
-- in each, and which fans the agency entrusts to the agent. Additive.
CREATE TABLE "agent_audience_exclusions" (
	"fan_id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"excluded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_audience_exclusions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_audience_starters" (
	"creator_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"platform_fan_id" text NOT NULL,
	CONSTRAINT "agent_audience_starters_platform_account_id_platform_fan_id_pk" PRIMARY KEY("platform_account_id","platform_fan_id")
);
--> statement-breakpoint
ALTER TABLE "agent_audience_starters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_audiences" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"everyone" boolean DEFAULT false NOT NULL,
	"no_list" boolean DEFAULT false NOT NULL,
	"starters_only" boolean DEFAULT false NOT NULL,
	"stop_after" integer,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_audiences_stop_after_check" CHECK ("agent_audiences"."stop_after" is null or "agent_audiences"."stop_after" >= 1)
);
--> statement-breakpoint
ALTER TABLE "agent_audiences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fan_list_members" (
	"list_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"platform_fan_id" text NOT NULL,
	CONSTRAINT "fan_list_members_list_id_platform_fan_id_pk" PRIMARY KEY("list_id","platform_fan_id")
);
--> statement-breakpoint
ALTER TABLE "fan_list_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fan_list_reads" (
	"platform_account_id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	"asked_at" timestamp with time zone,
	"tried_at" timestamp with time zone,
	"unmatched" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fan_list_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fan_lists" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"platform_list_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"entrusted" boolean DEFAULT false NOT NULL,
	"gone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fan_lists_platform_list_unique" UNIQUE("platform_account_id","platform_list_id"),
	CONSTRAINT "fan_lists_kind_check" CHECK ("fan_lists"."kind" in ('automatic', 'manual'))
);
--> statement-breakpoint
ALTER TABLE "fan_lists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_audience_exclusions" ADD CONSTRAINT "agent_audience_exclusions_fan_id_fans_id_fk" FOREIGN KEY ("fan_id") REFERENCES "public"."fans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_audience_exclusions" ADD CONSTRAINT "agent_audience_exclusions_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_audience_exclusions" ADD CONSTRAINT "agent_audience_exclusions_excluded_by_user_id_fk" FOREIGN KEY ("excluded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_audience_starters" ADD CONSTRAINT "agent_audience_starters_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_audience_starters" ADD CONSTRAINT "agent_audience_starters_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_audiences" ADD CONSTRAINT "agent_audiences_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_audiences" ADD CONSTRAINT "agent_audiences_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_list_members" ADD CONSTRAINT "fan_list_members_list_id_fan_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."fan_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_list_members" ADD CONSTRAINT "fan_list_members_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_list_members" ADD CONSTRAINT "fan_list_members_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_list_reads" ADD CONSTRAINT "fan_list_reads_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_list_reads" ADD CONSTRAINT "fan_list_reads_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_lists" ADD CONSTRAINT "fan_lists_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_lists" ADD CONSTRAINT "fan_lists_platform_account_id_platform_accounts_id_fk" FOREIGN KEY ("platform_account_id") REFERENCES "public"."platform_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_audience_exclusions_creator_idx" ON "agent_audience_exclusions" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "agent_audience_starters_creator_idx" ON "agent_audience_starters" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "fan_list_members_fan_idx" ON "fan_list_members" USING btree ("platform_account_id","platform_fan_id");--> statement-breakpoint
CREATE INDEX "fan_list_members_creator_idx" ON "fan_list_members" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "fan_list_reads_creator_idx" ON "fan_list_reads" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "fan_lists_creator_idx" ON "fan_lists" USING btree ("creator_id");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "agent_audience_exclusions" AS PERMISSIVE FOR ALL TO public USING ("agent_audience_exclusions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("agent_audience_exclusions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "agent_audience_exclusions" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "agent_audience_starters" AS PERMISSIVE FOR ALL TO public USING ("agent_audience_starters"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("agent_audience_starters"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "agent_audience_starters" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "agent_audiences" AS PERMISSIVE FOR ALL TO public USING ("agent_audiences"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("agent_audiences"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "agent_audiences" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fan_list_members" AS PERMISSIVE FOR ALL TO public USING ("fan_list_members"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fan_list_members"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "fan_list_members" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fan_list_reads" AS PERMISSIVE FOR ALL TO public USING ("fan_list_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fan_list_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "fan_list_reads" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fan_lists" AS PERMISSIVE FOR ALL TO public USING ("fan_lists"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fan_lists"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "fan_lists" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
-- The agency writes them inside `withTenant`; the service role only reads.
ALTER TABLE "fan_list_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_list_reads" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "fan_list_reads" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "fan_list_reads" TO impera_service;--> statement-breakpoint
ALTER TABLE "fan_lists" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_lists" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "fan_lists" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "fan_lists" TO impera_service;--> statement-breakpoint
ALTER TABLE "fan_list_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_list_members" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "fan_list_members" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "fan_list_members" TO impera_service;--> statement-breakpoint
ALTER TABLE "agent_audiences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "agent_audiences" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_audiences" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "agent_audiences" TO impera_service;--> statement-breakpoint
ALTER TABLE "agent_audience_starters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "agent_audience_starters" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_audience_starters" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "agent_audience_starters" TO impera_service;--> statement-breakpoint
ALTER TABLE "agent_audience_exclusions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "agent_audience_exclusions" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "agent_audience_exclusions" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "agent_audience_exclusions" TO impera_service;
