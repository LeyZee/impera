-- ADR 0120 § 1 and § 2, INS-01 lot c. Additive. Her Instagram account read only: the agency's Meta application
-- (`instagram_apps`, one row), the connected account with its sealed token (`instagram_accounts`), one consent in
-- progress (`instagram_connect_states`), all three closed to the application role (row security forced without any
-- policy, every right revoked); and her stories seen online (`instagram_stories`), written by the reading job under
-- the app role, one creator at a time (app.job = 'media_insights'), read as the readings of her media.
CREATE TABLE "instagram_accounts" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"account_ref" text NOT NULL,
	"username" text NOT NULL,
	"token_ciphertext" "bytea" NOT NULL,
	"key_version" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	"refreshed_at" timestamp with time zone NOT NULL,
	"last_read_at" timestamp with time zone,
	"failing_since" timestamp with time zone,
	"calls_window_start" timestamp with time zone,
	"calls_in_window" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "instagram_accounts_account_ref_unique" UNIQUE("account_ref")
);
--> statement-breakpoint
ALTER TABLE "instagram_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "instagram_apps" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"app_id" text NOT NULL,
	"secret_ciphertext" "bytea" NOT NULL,
	"key_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instagram_apps_singleton_check" CHECK ("instagram_apps"."singleton"),
	CONSTRAINT "instagram_apps_app_id_check" CHECK ("instagram_apps"."app_id" ~ '^[0-9]{5,32}$')
);
--> statement-breakpoint
ALTER TABLE "instagram_apps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_apps" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "instagram_connect_states" (
	"state_hash" text PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "instagram_connect_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_connect_states" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "instagram_stories" (
	"creator_id" uuid NOT NULL,
	"story_ref" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"views" integer NOT NULL,
	"reach" integer NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "instagram_stories_pk" PRIMARY KEY("creator_id","story_ref"),
	CONSTRAINT "instagram_stories_counts_check" CHECK ("instagram_stories"."views" >= 0 and "instagram_stories"."reach" >= 0)
);
--> statement-breakpoint
ALTER TABLE "instagram_stories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_stories" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_accounts" ADD CONSTRAINT "instagram_accounts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_connect_states" ADD CONSTRAINT "instagram_connect_states_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_stories" ADD CONSTRAINT "instagram_stories_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "insights_read" ON "instagram_stories" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "instagram_stories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "instagram_stories"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "job_read" ON "instagram_stories" AS PERMISSIVE FOR SELECT TO public USING ("instagram_stories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'media_insights');--> statement-breakpoint
CREATE POLICY "job_insert" ON "instagram_stories" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("instagram_stories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'media_insights');--> statement-breakpoint
CREATE POLICY "job_update" ON "instagram_stories" AS PERMISSIVE FOR UPDATE TO public USING ("instagram_stories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'media_insights') WITH CHECK ("instagram_stories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'media_insights');--> statement-breakpoint
CREATE POLICY "creator_closed" ON "instagram_stories" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
-- From nothing, whatever the default privileges gave.
REVOKE ALL ON "instagram_apps", "instagram_accounts", "instagram_connect_states", "instagram_stories" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "instagram_apps", "instagram_accounts", "instagram_connect_states", "instagram_stories" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "instagram_apps" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "instagram_accounts" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "instagram_connect_states" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "instagram_stories" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "instagram_stories" TO impera_service;
