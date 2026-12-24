-- ADR 0205. Additive. `releases` and `release_parts`: a session of hers going out on Reveal as a story, a post and a
-- Mass DM. Prepared by the code, one creator at a time (withTenantJob, app.job = 'releases'), once per drop. The owner
-- and an active manager, for the creators of his list, read and move them in the creator at hand; she reads her own, takes a part back and
-- proposes her words, nothing else; a chatter reads none. A part she took back never goes out again, whoever writes.
-- Nothing is ever deleted.
CREATE TABLE "release_parts" (
	"release_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"text" text NOT NULL,
	"drop_id" uuid NOT NULL,
	"file_id" uuid,
	"state" text DEFAULT 'to_review' NOT NULL,
	"removal_reason" text,
	"was_online" boolean DEFAULT false NOT NULL,
	"her_words" text,
	"said_by" text,
	"said_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_parts_pk" PRIMARY KEY("release_id","kind"),
	CONSTRAINT "release_parts_kind_check" CHECK ("release_parts"."kind" in ('story', 'post', 'mass_dm')),
	CONSTRAINT "release_parts_state_check" CHECK ("release_parts"."state" in ('to_review', 'set_aside', 'approved', 'scheduled', 'online', 'not_online', 'removal_due', 'removed')),
	CONSTRAINT "release_parts_removal_reason_check" CHECK ("release_parts"."removal_reason" in ('withdrawn', 'post_not_online')),
	CONSTRAINT "release_parts_text_check" CHECK (char_length("release_parts"."text") between 1 and 500 and ("release_parts"."her_words" is null or char_length("release_parts"."her_words") between 1 and 500)),
	CONSTRAINT "release_parts_removal_check" CHECK (("release_parts"."state" in ('removal_due', 'removed')) = ("release_parts"."removal_reason" is not null)),
	CONSTRAINT "release_parts_said_check" CHECK (("release_parts"."said_by" is null) = ("release_parts"."said_at" is null))
);
--> statement-breakpoint
ALTER TABLE "release_parts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_parts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "releases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"source_drop_id" uuid NOT NULL,
	"title" text NOT NULL,
	"audience" text NOT NULL,
	"day" date NOT NULL,
	"context" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "releases_creator_unique" UNIQUE("id","creator_id"),
	CONSTRAINT "releases_drop_unique" UNIQUE("creator_id","source_drop_id"),
	CONSTRAINT "releases_audience_check" CHECK ("releases"."audience" in ('fans', 'everyone')),
	CONSTRAINT "releases_text_check" CHECK (char_length("releases"."title") between 1 and 60 and char_length("releases"."context") between 1 and 400)
);
--> statement-breakpoint
ALTER TABLE "releases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "releases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_parts" ADD CONSTRAINT "release_parts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_parts" ADD CONSTRAINT "release_parts_said_by_user_id_fk" FOREIGN KEY ("said_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_parts" ADD CONSTRAINT "release_parts_release_fk" FOREIGN KEY ("release_id","creator_id") REFERENCES "public"."releases"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_parts" ADD CONSTRAINT "release_parts_drop_fk" FOREIGN KEY ("drop_id","creator_id") REFERENCES "public"."content_drops"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_drop_fk" FOREIGN KEY ("source_drop_id","creator_id") REFERENCES "public"."content_drops"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "release_parts_state_idx" ON "release_parts" USING btree ("creator_id","state");--> statement-breakpoint
CREATE INDEX "releases_day_idx" ON "releases" USING btree ("creator_id","day");--> statement-breakpoint
CREATE POLICY "hers_read" ON "release_parts" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "hers_update" ON "release_parts" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) = 'creator' and "release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK (current_setting('app.account_role', true) = 'creator' and "release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_read" ON "release_parts" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_parts"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "team_update" ON "release_parts" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_parts"."creator_id" = any(u.creator_ids))))) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_parts"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_parts" AS PERMISSIVE FOR SELECT TO public USING ("release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_insert" ON "release_parts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "hers_read" ON "releases" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "releases"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_read" ON "releases" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "releases"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "releases"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "team_update" ON "releases" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "releases"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "releases"."creator_id" = any(u.creator_ids))))) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "releases"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "releases"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "preparing_read" ON "releases" AS PERMISSIVE FOR SELECT TO public USING ("releases"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_insert" ON "releases" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("releases"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
-- From nothing, whatever the default privileges gave: nobody removes a release nor changes what it is made of. The
-- service role has no use of it.
REVOKE ALL ON "releases" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "releases" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "release_parts" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "release_parts" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "releases" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("context", "updated_at") ON "releases" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "release_parts" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("at", "text", "state", "removal_reason", "was_online", "her_words", "said_by", "said_at", "updated_at") ON "release_parts" TO nirvana_app;--> statement-breakpoint
CREATE FUNCTION "guard_release_part_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Taken back by her: it is deleted by hand, then it stays out.
  IF OLD.removal_reason = 'withdrawn'
     AND (NEW.removal_reason IS DISTINCT FROM 'withdrawn' OR (OLD.state = 'removed' AND NEW.state <> 'removed')) THEN
    RAISE EXCEPTION 'release_parts: a part she took back never goes out again' USING ERRCODE = 'restrict_violation';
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
$$;--> statement-breakpoint
CREATE TRIGGER "guard_release_part_change" BEFORE UPDATE ON "release_parts" FOR EACH ROW EXECUTE FUNCTION "guard_release_part_change"();
