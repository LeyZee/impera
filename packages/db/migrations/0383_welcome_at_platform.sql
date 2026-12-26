CREATE TABLE "platform_subscribers" (
	"platform_account_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"platform_fan_id" text NOT NULL,
	"subscribed_at" timestamp with time zone NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "platform_subscribers_platform_account_id_platform_fan_id_pk" PRIMARY KEY("platform_account_id","platform_fan_id")
);
--> statement-breakpoint
ALTER TABLE "platform_subscribers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscriber_reads" (
	"platform_account_id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	"tried_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscriber_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "welcome_reads" (
	"platform_account_id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"steps" jsonb NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "welcome_reads_steps_check" CHECK (jsonb_typeof("welcome_reads"."steps") = 'array')
);
--> statement-breakpoint
ALTER TABLE "welcome_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "welcome_writes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"gesture" text NOT NULL,
	"before" jsonb NOT NULL,
	"steps" jsonb NOT NULL,
	"asked_by" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"outcome" text,
	"settled_at" timestamp with time zone,
	CONSTRAINT "welcome_writes_gesture_check" CHECK ("welcome_writes"."gesture" in ('put', 'restore', 'before', 'cut')),
	CONSTRAINT "welcome_writes_outcome_check" CHECK ("welcome_writes"."outcome" in ('done', 'text_refused', 'refused', 'not_done')),
	CONSTRAINT "welcome_writes_settled_check" CHECK (("welcome_writes"."outcome" is null) = ("welcome_writes"."settled_at" is null)),
	CONSTRAINT "welcome_writes_steps_check" CHECK (jsonb_typeof("welcome_writes"."before") = 'array' and jsonb_typeof("welcome_writes"."steps") = 'array')
);
--> statement-breakpoint
ALTER TABLE "welcome_writes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "arrival_texts" ADD COLUMN "media_refs" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_subscribers" ADD CONSTRAINT "platform_subscribers_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_subscribers" ADD CONSTRAINT "platform_subscribers_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriber_reads" ADD CONSTRAINT "subscriber_reads_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriber_reads" ADD CONSTRAINT "subscriber_reads_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "welcome_reads" ADD CONSTRAINT "welcome_reads_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "welcome_reads" ADD CONSTRAINT "welcome_reads_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "welcome_writes" ADD CONSTRAINT "welcome_writes_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "welcome_writes" ADD CONSTRAINT "welcome_writes_asked_by_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "welcome_writes" ADD CONSTRAINT "welcome_writes_account_creator_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_subscribers_creator_idx" ON "platform_subscribers" USING btree ("creator_id","subscribed_at");--> statement-breakpoint
CREATE INDEX "subscriber_reads_creator_idx" ON "subscriber_reads" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "welcome_reads_creator_idx" ON "welcome_reads" USING btree ("creator_id");--> statement-breakpoint
CREATE INDEX "welcome_writes_creator_idx" ON "welcome_writes" USING btree ("creator_id","asked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "welcome_writes_open_unique" ON "welcome_writes" USING btree ("platform_account_id") WHERE "welcome_writes"."outcome" is null;--> statement-breakpoint
ALTER TABLE "arrival_texts" ADD CONSTRAINT "arrival_texts_media_refs_check" CHECK (cardinality("arrival_texts"."media_refs") = 0 or ("arrival_texts"."media" <> 'none' and cardinality("arrival_texts"."media_refs") <= 30));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "platform_subscribers" AS PERMISSIVE FOR ALL TO public USING ("platform_subscribers"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("platform_subscribers"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "platform_subscribers" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "subscriber_reads" AS PERMISSIVE FOR ALL TO public USING ("subscriber_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("subscriber_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "subscriber_reads" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_read" ON "welcome_reads" AS PERMISSIVE FOR SELECT TO public USING ("welcome_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "agency_insert" ON "welcome_reads" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("welcome_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "welcome_reads"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "agency_update" ON "welcome_reads" AS PERMISSIVE FOR UPDATE TO public USING ("welcome_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "welcome_reads"."creator_id" = any(u.creator_ids))))) WITH CHECK ("welcome_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "welcome_reads"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "creator_closed" ON "welcome_reads" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "agency_read" ON "welcome_writes" AS PERMISSIVE FOR SELECT TO public USING ("welcome_writes"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "welcome_writes"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "owner_insert" ON "welcome_writes" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("welcome_writes"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner' and "welcome_writes"."asked_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "agency_update" ON "welcome_writes" AS PERMISSIVE FOR UPDATE TO public USING ("welcome_writes"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "welcome_writes"."creator_id" = any(u.creator_ids)))) and "welcome_writes"."outcome" is null) WITH CHECK ("welcome_writes"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "welcome_writes"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "creator_closed" ON "welcome_writes" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
-- ADR 0214: read and written under the policies above, never deleted.
ALTER TABLE "welcome_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "welcome_writes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_subscribers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscriber_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "welcome_reads", "welcome_writes", "platform_subscribers", "subscriber_reads" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "welcome_reads", "platform_subscribers", "subscriber_reads" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "welcome_writes" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("outcome", "settled_at") ON "welcome_writes" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "welcome_reads", "welcome_writes", "platform_subscribers", "subscriber_reads" TO impera_service;
