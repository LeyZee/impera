-- ADR 0205 § 4 and § 7. Additive. `release_settings`: the days and the hours her releases are prepared for, written by
-- the owner, read by her manager and by the job. `release_attempts`: how often the texts of a session were asked, the
-- job's alone. The job may also take back the parts of a session that left her drops (`media_gone`, `withdrawn`), and
-- move them no other way. Nothing is ever deleted.
CREATE TABLE "release_attempts" (
	"drop_id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"tries" integer NOT NULL,
	"tried_at" timestamp with time zone NOT NULL,
	CONSTRAINT "release_attempts_tries_check" CHECK ("release_attempts"."tries" >= 0)
);
--> statement-breakpoint
ALTER TABLE "release_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_attempts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "release_settings" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"days" integer[] NOT NULL,
	"story_minute" integer NOT NULL,
	"post_minute" integer NOT NULL,
	"mass_dm_minute" integer NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_settings_days_check" CHECK ("release_settings"."days" <@ array[1, 2, 3, 4, 5, 6, 7]),
	CONSTRAINT "release_settings_minutes_check" CHECK ("release_settings"."story_minute" between 0 and 1439 and "release_settings"."post_minute" between 0 and 1439 and "release_settings"."mass_dm_minute" between 0 and 1439 and "release_settings"."mass_dm_minute" > "release_settings"."post_minute")
);
--> statement-breakpoint
ALTER TABLE "release_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "llm_calls" DROP CONSTRAINT "llm_calls_purpose_check";--> statement-breakpoint
ALTER TABLE "release_parts" DROP CONSTRAINT "release_parts_removal_reason_check";--> statement-breakpoint
ALTER TABLE "release_attempts" ADD CONSTRAINT "release_attempts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_attempts" ADD CONSTRAINT "release_attempts_drop_fk" FOREIGN KEY ("drop_id","creator_id") REFERENCES "public"."content_drops"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_settings" ADD CONSTRAINT "release_settings_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_settings" ADD CONSTRAINT "release_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_purpose_check" CHECK ("llm_calls"."purpose" in ('chatting', 'trend_watch', 'probe', 'instagram_comment', 'media', 'telegram', 'instagram_caption', 'script_writer', 'release_texts'));--> statement-breakpoint
ALTER TABLE "release_parts" ADD CONSTRAINT "release_parts_removal_reason_check" CHECK ("release_parts"."removal_reason" in ('withdrawn', 'post_not_online', 'media_gone'));--> statement-breakpoint
CREATE POLICY "preparing_take_back" ON "release_parts" AS PERMISSIVE FOR UPDATE TO public USING ("release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases') WITH CHECK ("release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases' and "release_parts"."state" in ('removal_due', 'removed') and "release_parts"."removal_reason" in ('withdrawn', 'media_gone'));--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_attempts" AS PERMISSIVE FOR SELECT TO public USING ("release_attempts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_insert" ON "release_attempts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("release_attempts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_update" ON "release_attempts" AS PERMISSIVE FOR UPDATE TO public USING ("release_attempts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases') WITH CHECK ("release_attempts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "team_read" ON "release_settings" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_settings"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "owner_insert" ON "release_settings" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "release_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_update" ON "release_settings" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "release_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_settings" AS PERMISSIVE FOR SELECT TO public USING ("release_settings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
-- From nothing, whatever the default privileges gave. The service role has no use of them.
REVOKE ALL ON "release_settings" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "release_settings" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "release_attempts" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "release_attempts" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "release_settings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("days", "story_minute", "post_minute", "mass_dm_minute", "updated_by", "updated_at") ON "release_settings" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "release_attempts" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("tries", "tried_at") ON "release_attempts" TO nirvana_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "guard_release_part_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Taken back by her, or with its session: it is deleted by hand, then it stays out.
  IF OLD.removal_reason IN ('withdrawn', 'media_gone')
     AND (NEW.removal_reason IS DISTINCT FROM OLD.removal_reason OR (OLD.state = 'removed' AND NEW.state <> 'removed')) THEN
    RAISE EXCEPTION 'release_parts: a part taken back never goes out again' USING ERRCODE = 'restrict_violation';
  END IF;
  IF current_setting('app.account_role', true) = 'creator' THEN
    -- Her account takes a part back or proposes her words: the rest is the agency's to say.
    IF NEW.at IS DISTINCT FROM OLD.at
       OR NEW.text IS DISTINCT FROM OLD.text
       OR NEW.said_by IS DISTINCT FROM OLD.said_by
       OR NEW.said_at IS DISTINCT FROM OLD.said_at
       OR (NEW.state IS DISTINCT FROM OLD.state AND NEW.removal_reason IS DISTINCT FROM 'withdrawn')
       OR (NEW.state = OLD.state AND NEW.removal_reason IS DISTINCT FROM OLD.removal_reason
           AND NEW.removal_reason IS DISTINCT FROM 'withdrawn')
       OR NEW.was_online IS DISTINCT FROM (OLD.was_online OR (OLD.state = 'online' AND NEW.state <> 'online')) THEN
      RAISE EXCEPTION 'release_parts: she takes a part back or proposes her words, nothing else' USING ERRCODE = 'restrict_violation';
    END IF;
    -- What a person put in Reveal is still there until someone deletes it.
    IF NEW.state = 'removed' AND OLD.state IN ('scheduled', 'online', 'removal_due') THEN
      RAISE EXCEPTION 'release_parts: a part in Reveal is to delete there first' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
