CREATE TABLE "chatter_sample_conversations" (
	"sample_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"member_messages" integer NOT NULL,
	"first_at" timestamp with time zone,
	CONSTRAINT "chatter_sample_conversations_sample_id_conversation_id_pk" PRIMARY KEY("sample_id","conversation_id"),
	CONSTRAINT "chatter_sample_conversations_position_unique" UNIQUE("sample_id","position"),
	CONSTRAINT "chatter_sample_conversations_position_check" CHECK ("chatter_sample_conversations"."position" >= 0 and "chatter_sample_conversations"."position" < 20),
	CONSTRAINT "chatter_sample_conversations_messages_check" CHECK ("chatter_sample_conversations"."member_messages" >= 0)
);
--> statement-breakpoint
ALTER TABLE "chatter_sample_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chatter_sample_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sample_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"felt" text NOT NULL,
	"instead" text[] DEFAULT '{}'::text[] NOT NULL,
	"guilt" boolean DEFAULT false NOT NULL,
	"message_ids" uuid[] NOT NULL,
	"catalog_remark_id" uuid,
	CONSTRAINT "chatter_sample_points_position_unique" UNIQUE("sample_id","conversation_id","position"),
	CONSTRAINT "chatter_sample_points_sample_unique" UNIQUE("id","sample_id"),
	CONSTRAINT "chatter_sample_points_kind_check" CHECK ("chatter_sample_points"."kind" in ('good', 'bad')),
	CONSTRAINT "chatter_sample_points_title_check" CHECK (char_length("chatter_sample_points"."title") between 1 and 160),
	CONSTRAINT "chatter_sample_points_felt_check" CHECK (char_length("chatter_sample_points"."felt") between 1 and 600),
	CONSTRAINT "chatter_sample_points_instead_check" CHECK (coalesce(array_length("chatter_sample_points"."instead", 1), 0) <= 3),
	CONSTRAINT "chatter_sample_points_messages_check" CHECK (array_length("chatter_sample_points"."message_ids", 1) between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "chatter_sample_points" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chatter_sample_removal_reasons" (
	"point_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "chatter_sample_removal_reasons_reason_check" CHECK (char_length("chatter_sample_removal_reasons"."reason") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "chatter_sample_removal_reasons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chatter_sample_removals" (
	"point_id" uuid PRIMARY KEY NOT NULL,
	"sample_id" uuid NOT NULL,
	"removed_by" text NOT NULL,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chatter_sample_removals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chatter_sample_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"size" integer NOT NULL,
	"size_few" integer NOT NULL,
	"min_messages" integer NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chatter_sample_settings_single_check" CHECK ("chatter_sample_settings"."id" = 1),
	CONSTRAINT "chatter_sample_settings_size_check" CHECK ("chatter_sample_settings"."size" between 1 and 20 and "chatter_sample_settings"."size_few" between 1 and "chatter_sample_settings"."size"),
	CONSTRAINT "chatter_sample_settings_messages_check" CHECK ("chatter_sample_settings"."min_messages" between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "chatter_sample_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chatter_weekly_samples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creator_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"seed" text NOT NULL,
	"drawn_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	CONSTRAINT "chatter_weekly_samples_week_unique" UNIQUE("creator_id","member_id","week_start"),
	CONSTRAINT "chatter_weekly_samples_status_check" CHECK ("chatter_weekly_samples"."status" in ('pending', 'approved')),
	CONSTRAINT "chatter_weekly_samples_approval_check" CHECK (("chatter_weekly_samples"."status" = 'pending' and "chatter_weekly_samples"."approved_by" is null and "chatter_weekly_samples"."approved_at" is null) or ("chatter_weekly_samples"."status" = 'approved' and "chatter_weekly_samples"."approved_by" is not null and "chatter_weekly_samples"."approved_at" is not null)),
	CONSTRAINT "chatter_weekly_samples_monday_check" CHECK (extract(isodow from "chatter_weekly_samples"."week_start") = 1),
	CONSTRAINT "chatter_weekly_samples_seed_check" CHECK (char_length("chatter_weekly_samples"."seed") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "chatter_weekly_samples" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_sample_conversations" ADD CONSTRAINT "chatter_sample_conversations_sample_id_chatter_weekly_samples_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."chatter_weekly_samples"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_conversations" ADD CONSTRAINT "chatter_sample_conversations_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_points" ADD CONSTRAINT "chatter_sample_points_conversation_fk" FOREIGN KEY ("sample_id","conversation_id") REFERENCES "public"."chatter_sample_conversations"("sample_id","conversation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_removal_reasons" ADD CONSTRAINT "chatter_sample_removal_reasons_point_id_chatter_sample_removals_point_id_fk" FOREIGN KEY ("point_id") REFERENCES "public"."chatter_sample_removals"("point_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_removals" ADD CONSTRAINT "chatter_sample_removals_sample_id_chatter_weekly_samples_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."chatter_weekly_samples"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_removals" ADD CONSTRAINT "chatter_sample_removals_removed_by_user_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_removals" ADD CONSTRAINT "chatter_sample_removals_point_fk" FOREIGN KEY ("point_id","sample_id") REFERENCES "public"."chatter_sample_points"("id","sample_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_sample_settings" ADD CONSTRAINT "chatter_sample_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_weekly_samples" ADD CONSTRAINT "chatter_weekly_samples_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_weekly_samples" ADD CONSTRAINT "chatter_weekly_samples_member_id_team_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."team_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_weekly_samples" ADD CONSTRAINT "chatter_weekly_samples_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "owner_or_mine_read" ON "chatter_sample_conversations" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner' or exists (select 1 from chatter_weekly_samples s join team_members m on m.id = s.member_id where s.id = "chatter_sample_conversations"."sample_id" and s.status = 'approved' and m.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY "owner_read" ON "chatter_sample_points" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "mine_read" ON "chatter_sample_points" AS PERMISSIVE FOR SELECT TO public USING (exists (select 1 from chatter_weekly_samples s join team_members m on m.id = s.member_id where s.id = "chatter_sample_points"."sample_id" and s.status = 'approved' and m.user_id = nullif(current_setting('app.user_id', true), '')) and not exists (select 1 from chatter_sample_removals r where r.point_id = "chatter_sample_points"."id"));--> statement-breakpoint
CREATE POLICY "owner_read" ON "chatter_sample_removal_reasons" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "chatter_sample_removal_reasons" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and exists (select 1 from chatter_sample_removals r join chatter_weekly_samples s on s.id = r.sample_id where r.point_id = "chatter_sample_removal_reasons"."point_id" and s.status = 'pending'));--> statement-breakpoint
CREATE POLICY "owner_delete" ON "chatter_sample_removal_reasons" AS PERMISSIVE FOR DELETE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner' and exists (select 1 from chatter_sample_removals r join chatter_weekly_samples s on s.id = r.sample_id where r.point_id = "chatter_sample_removal_reasons"."point_id" and s.status = 'pending'));--> statement-breakpoint
CREATE POLICY "owner_or_mine_read" ON "chatter_sample_removals" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner' or exists (select 1 from chatter_weekly_samples s join team_members m on m.id = s.member_id where s.id = "chatter_sample_removals"."sample_id" and s.status = 'approved' and m.user_id = nullif(current_setting('app.user_id', true), '')));--> statement-breakpoint
CREATE POLICY "owner_insert" ON "chatter_sample_removals" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "chatter_sample_removals"."removed_by" = nullif(current_setting('app.user_id', true), '') and "chatter_sample_removals"."removed_at" = now() and exists (select 1 from chatter_weekly_samples s where s.id = "chatter_sample_removals"."sample_id" and s.status = 'pending'));--> statement-breakpoint
CREATE POLICY "owner_delete" ON "chatter_sample_removals" AS PERMISSIVE FOR DELETE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner' and exists (select 1 from chatter_weekly_samples s where s.id = "chatter_sample_removals"."sample_id" and s.status = 'pending'));--> statement-breakpoint
CREATE POLICY "owner_read" ON "chatter_sample_settings" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "chatter_sample_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "chatter_sample_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_update" ON "chatter_sample_settings" AS PERMISSIVE FOR UPDATE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "chatter_sample_settings"."updated_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_or_mine_read" ON "chatter_weekly_samples" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner' or ("chatter_weekly_samples"."status" = 'approved' and exists (select 1 from team_members m where m.id = "chatter_weekly_samples"."member_id" and m.user_id = nullif(current_setting('app.user_id', true), ''))));--> statement-breakpoint
CREATE POLICY "owner_approve" ON "chatter_weekly_samples" AS PERMISSIVE FOR UPDATE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner' and "chatter_weekly_samples"."status" = 'pending') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "chatter_weekly_samples"."status" = 'approved' and "chatter_weekly_samples"."approved_by" = nullif(current_setting('app.user_id', true), '') and "chatter_weekly_samples"."approved_at" = now());--> statement-breakpoint
-- The week's sample of the chatter's review (method § 10.18, ADR 0170 § 33), and the owner's settings of its draw. Forced, so that even the tables' owner
-- goes through RLS. The draw and the agent's points are the worker's (service role, INSERT only), kept as they were;
-- the owner validates a sample once and removes or puts back points while it waits; the chatter reads his own once
-- validated, never a removed point nor the owner's reason.
ALTER TABLE "chatter_weekly_samples" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_sample_conversations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_sample_points" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_sample_removals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_sample_removal_reasons" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_sample_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- What was drawn and what the agent wrote are never changed nor deleted; a sample is never deleted.
CREATE TRIGGER "chatter_sample_conversations_append_only" BEFORE UPDATE OR DELETE ON "chatter_sample_conversations"
  FOR EACH ROW EXECUTE FUNCTION "refuse_change"();--> statement-breakpoint
CREATE TRIGGER "chatter_sample_points_append_only" BEFORE UPDATE OR DELETE ON "chatter_sample_points"
  FOR EACH ROW EXECUTE FUNCTION "refuse_change"();--> statement-breakpoint
CREATE TRIGGER "chatter_weekly_samples_never_deleted" BEFORE DELETE ON "chatter_weekly_samples"
  FOR EACH ROW EXECUTE FUNCTION "refuse_change"();--> statement-breakpoint
-- From nothing, whatever the default privileges of the base gave (a TRUNCATE would pass the RLS and the triggers).
REVOKE ALL ON "chatter_weekly_samples" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_weekly_samples" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_conversations" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_conversations" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_points" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_points" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_removals" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_removals" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_removal_reasons" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_removal_reasons" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_settings" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_sample_settings" FROM impera_service;--> statement-breakpoint
GRANT SELECT ON "chatter_weekly_samples" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("status", "approved_by", "approved_at") ON "chatter_weekly_samples" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "chatter_sample_conversations" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "chatter_sample_points" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "chatter_sample_removals" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "chatter_sample_removal_reasons" TO nirvana_app;--> statement-breakpoint
-- The owner enters the draw's numbers (rule 8 bis); the worker only reads them.
GRANT SELECT, INSERT ON "chatter_sample_settings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("size", "size_few", "min_messages", "updated_by", "updated_at") ON "chatter_sample_settings" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "chatter_weekly_samples" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "chatter_sample_conversations" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "chatter_sample_points" TO impera_service;--> statement-breakpoint
GRANT SELECT ON "chatter_sample_settings" TO impera_service;
