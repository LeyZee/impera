CREATE TABLE "everyday_mentions" (
	"subject_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"fan_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "everyday_mentions_subject_id_fan_id_pk" PRIMARY KEY("subject_id","fan_id")
);
--> statement-breakpoint
ALTER TABLE "everyday_mentions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "everyday_settings" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"before_purchase" integer,
	"per_week" integer,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "everyday_settings_limits_check" CHECK (("everyday_settings"."before_purchase" is null or "everyday_settings"."before_purchase" between 0 and 99) and ("everyday_settings"."per_week" is null or "everyday_settings"."per_week" between 0 and 99))
);
--> statement-breakpoint
ALTER TABLE "everyday_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "everyday_subjects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"label" text NOT NULL,
	"label_key" text NOT NULL,
	"medium" text NOT NULL,
	"state" text DEFAULT 'asked' NOT NULL,
	"answered_at" timestamp with time zone,
	"answered_by" text,
	"fans" integer DEFAULT 0 NOT NULL,
	"last_mention_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "everyday_subjects_key_unique" UNIQUE("creator_id","label_key"),
	CONSTRAINT "everyday_subjects_creator_unique" UNIQUE("id","creator_id"),
	CONSTRAINT "everyday_subjects_medium_check" CHECK ("everyday_subjects"."medium" in ('photo', 'video')),
	CONSTRAINT "everyday_subjects_state_check" CHECK ("everyday_subjects"."state" in ('asked', 'accepted', 'declined')),
	CONSTRAINT "everyday_subjects_label_check" CHECK (char_length("everyday_subjects"."label") between 1 and 40 and char_length("everyday_subjects"."label_key") between 1 and 40),
	CONSTRAINT "everyday_subjects_fans_check" CHECK ("everyday_subjects"."fans" >= 0),
	CONSTRAINT "everyday_subjects_answer_check" CHECK (("everyday_subjects"."state" = 'asked') = ("everyday_subjects"."answered_at" is null) and ("everyday_subjects"."answered_at" is null) = ("everyday_subjects"."answered_by" is null))
);
--> statement-breakpoint
ALTER TABLE "everyday_subjects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_drops" DROP CONSTRAINT "content_drops_category_check";--> statement-breakpoint
ALTER TABLE "content_drops" DROP CONSTRAINT "content_drops_corrected_from_check";--> statement-breakpoint
ALTER TABLE "content_requests" DROP CONSTRAINT "content_requests_category_check";--> statement-breakpoint
ALTER TABLE "content_drops" ADD COLUMN "everyday_subject_id" uuid;--> statement-breakpoint
ALTER TABLE "everyday_mentions" ADD CONSTRAINT "everyday_mentions_subject_fk" FOREIGN KEY ("subject_id","creator_id") REFERENCES "public"."everyday_subjects"("id","creator_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "everyday_mentions" ADD CONSTRAINT "everyday_mentions_fan_fk" FOREIGN KEY ("fan_id","creator_id") REFERENCES "public"."fans"("id","creator_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "everyday_settings" ADD CONSTRAINT "everyday_settings_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "everyday_settings" ADD CONSTRAINT "everyday_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "everyday_subjects" ADD CONSTRAINT "everyday_subjects_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "everyday_subjects" ADD CONSTRAINT "everyday_subjects_answered_by_user_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "everyday_mentions_fan_idx" ON "everyday_mentions" USING btree ("fan_id");--> statement-breakpoint
CREATE INDEX "everyday_subjects_last_mention_idx" ON "everyday_subjects" USING btree ("creator_id","last_mention_at");--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_everyday_subject_fk" FOREIGN KEY ("everyday_subject_id","creator_id") REFERENCES "public"."everyday_subjects"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_everyday_check" CHECK (("content_drops"."category" = 'everyday') = ("content_drops"."everyday_subject_id" is not null));--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_category_check" CHECK ("content_drops"."category" in ('feed_shoot', 'feed_video', 'script', 'mass_dm', 'reveal_story', 'instagram_story', 'instagram_reel', 'instagram_post', 'telegram_post', 'whale_gift', 'voice_beep', 'voice_real', 'sale_video', 'everyday'));--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_corrected_from_check" CHECK ("content_drops"."corrected_from" in ('feed_shoot', 'feed_video', 'script', 'mass_dm', 'reveal_story', 'instagram_story', 'instagram_reel', 'instagram_post', 'telegram_post', 'whale_gift', 'voice_beep', 'voice_real', 'sale_video', 'everyday'));--> statement-breakpoint
ALTER TABLE "content_requests" ADD CONSTRAINT "content_requests_category_check" CHECK ("content_requests"."category" in ('feed_shoot', 'feed_video', 'script', 'mass_dm', 'reveal_story', 'instagram_story', 'instagram_reel', 'instagram_post', 'telegram_post', 'whale_gift', 'voice_beep', 'voice_real', 'sale_video', 'everyday'));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "everyday_mentions" AS PERMISSIVE FOR ALL TO public USING ("everyday_mentions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("everyday_mentions"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "everyday_mentions" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "team_reach" ON "everyday_mentions" AS RESTRICTIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') is null or nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "everyday_mentions"."creator_id" = any(u.creator_ids))));--> statement-breakpoint
CREATE POLICY "tenant_read" ON "everyday_settings" AS PERMISSIVE FOR SELECT TO public USING ("everyday_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and coalesce(nullif(current_setting('app.team_scope', true), ''), 'owner') in ('owner', 'agency'));--> statement-breakpoint
CREATE POLICY "owner_insert" ON "everyday_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "everyday_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "everyday_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "everyday_settings" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "everyday_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and nullif(current_setting('app.team_scope', true), '') = 'owner' and "everyday_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "everyday_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "everyday_subjects" AS PERMISSIVE FOR ALL TO public USING ("everyday_subjects"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("everyday_subjects"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_names" ON "everyday_subjects" AS RESTRICTIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' or ("everyday_subjects"."state" = 'accepted' and "everyday_subjects"."answered_by" = nullif(current_setting('app.user_id', true), '') and "everyday_subjects"."fans" = 0));--> statement-breakpoint
CREATE POLICY "creator_answers" ON "everyday_subjects" AS RESTRICTIVE FOR UPDATE TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' or "everyday_subjects"."answered_by" is null or "everyday_subjects"."answered_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
-- ADR 0203: her everyday subjects and who spoke of each. The agent's turn writes them under her RLS (`withTenant`); she
-- reads her subjects and answers, never who spoke. A name never changes once written; nothing is deleted by the app.
ALTER TABLE "everyday_subjects" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "everyday_mentions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "everyday_subjects" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "everyday_subjects" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "everyday_mentions" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "everyday_mentions" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "everyday_subjects" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("state", "answered_at", "answered_by", "fans", "last_mention_at") ON "everyday_subjects" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "everyday_mentions" TO nirvana_app;--> statement-breakpoint
-- The notice's job reads what waits for her answer; who spoke of it stays out of its reach.
GRANT SELECT ON "everyday_subjects" TO impera_service;
--> statement-breakpoint
-- Whether Lyah may send, and how many: the owner's to write (policies), the agent's turn and the routes to read.
ALTER TABLE "everyday_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "everyday_settings" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "everyday_settings" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "everyday_settings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("enabled", "before_purchase", "per_week", "updated_by", "updated_at") ON "everyday_settings" TO nirvana_app;
