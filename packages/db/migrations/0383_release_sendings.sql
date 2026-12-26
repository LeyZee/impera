-- ADR 0205, avenant du 26/12 au soir. Additive. `release_publishing`: what Impera may program at Reveal by itself, one
-- switch by gesture and a ceiling, the owner's to write; no row is nothing. `release_sendings`: one row a part it
-- programmed or tried to, written by the job before Reveal is asked.
CREATE TABLE "release_publishing" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"story" boolean NOT NULL,
	"post" boolean NOT NULL,
	"mass_dm" boolean NOT NULL,
	"per_day" integer,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_publishing_per_day_check" CHECK (coalesce("release_publishing"."per_day" between 1 and 200, not ("release_publishing"."story" or "release_publishing"."post" or "release_publishing"."mass_dm")))
);
--> statement-breakpoint
ALTER TABLE "release_publishing" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_publishing" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "release_sendings" (
	"release_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"platform_account_id" uuid,
	"step" text NOT NULL,
	"reason" text,
	"ref" text,
	"at" timestamp with time zone NOT NULL,
	"text" text NOT NULL,
	"media_refs" text[] NOT NULL,
	"list_refs" text[] NOT NULL,
	"is_public" boolean NOT NULL,
	"asked_at" timestamp with time zone,
	"since" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_sendings_pk" PRIMARY KEY("release_id","kind"),
	CONSTRAINT "release_sendings_ref_unique" UNIQUE("platform_account_id","kind","ref"),
	CONSTRAINT "release_sendings_kind_check" CHECK ("release_sendings"."kind" in ('story', 'post', 'mass_dm')),
	CONSTRAINT "release_sendings_step_check" CHECK ("release_sendings"."step" in ('waiting', 'programming', 'accepted', 'programmed', 'out', 'missing', 'failed', 'removed')),
	CONSTRAINT "release_sendings_reason_check" CHECK ("release_sendings"."reason" in ('unprogrammable', 'text_refused', 'key_refused', 'refused', 'too_late', 'wrong_hour', 'unconfirmed', 'not_linked', 'media_missing', 'list_missing', 'day_full', 'removal_refused', 'already_leaving')),
	CONSTRAINT "release_sendings_failed_check" CHECK (("release_sendings"."step" = 'failed') = ("release_sendings"."reason" is not null)),
	CONSTRAINT "release_sendings_ref_check" CHECK ("release_sendings"."step" not in ('accepted', 'programmed', 'out', 'missing') or "release_sendings"."ref" is not null),
	CONSTRAINT "release_sendings_asked_check" CHECK ("release_sendings"."step" in ('waiting', 'failed') or ("release_sendings"."asked_at" is not null and "release_sendings"."platform_account_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "release_sendings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_sendings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_publishing" ADD CONSTRAINT "release_publishing_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_publishing" ADD CONSTRAINT "release_publishing_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_sendings" ADD CONSTRAINT "release_sendings_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_sendings" ADD CONSTRAINT "release_sendings_part_fk" FOREIGN KEY ("release_id","kind") REFERENCES "public"."release_parts"("release_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_sendings" ADD CONSTRAINT "release_sendings_release_fk" FOREIGN KEY ("release_id","creator_id") REFERENCES "public"."releases"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_sendings" ADD CONSTRAINT "release_sendings_account_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "release_sendings_step_idx" ON "release_sendings" USING btree ("creator_id","step");--> statement-breakpoint
CREATE POLICY "publishing_move" ON "release_parts" AS PERMISSIVE FOR UPDATE TO public USING ("release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases') WITH CHECK ("release_parts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases' and (("release_parts"."kind" = 'mass_dm' and "release_parts"."state" = 'removal_due' and "release_parts"."removal_reason" = 'post_not_online') or exists (select 1 from "release_sendings" s where s.release_id = "release_parts"."release_id" and s.kind = "release_parts"."kind")));--> statement-breakpoint
CREATE POLICY "owner_read" ON "release_publishing" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_publishing"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "release_publishing" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "release_publishing"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_update" ON "release_publishing" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_publishing"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "release_publishing"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_publishing" AS PERMISSIVE FOR SELECT TO public USING ("release_publishing"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "hers_read" ON "release_sendings" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) = 'creator' and "release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "team_read" ON "release_sendings" AS PERMISSIVE FOR SELECT TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_sendings"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
CREATE POLICY "team_deleted" ON "release_sendings" AS PERMISSIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator' and "release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_sendings"."creator_id" = any(u.creator_ids))))) WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator' and "release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "release_sendings"."creator_id" = any(u.creator_ids)))) and "release_sendings"."step" = 'removed');--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_sendings" AS PERMISSIVE FOR SELECT TO public USING ("release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_insert" ON "release_sendings" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_update" ON "release_sendings" AS PERMISSIVE FOR UPDATE TO public USING ("release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases') WITH CHECK ("release_sendings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "releases_read" ON "content_drop_files" AS PERMISSIVE FOR SELECT TO public USING ("content_drop_files"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "releases_read" ON "content_drops" AS PERMISSIVE FOR SELECT TO public USING ("content_drops"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
GRANT SELECT, INSERT ON "release_publishing" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("story", "post", "mass_dm", "per_day", "updated_by", "updated_at") ON "release_publishing" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "release_sendings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("platform_account_id", "step", "reason", "ref", "at", "text", "media_refs", "list_refs", "is_public", "asked_at", "since", "updated_at") ON "release_sendings" TO nirvana_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "guard_release_part_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Taken back by her, or with its session: it is deleted by hand, then it stays out.
  IF OLD.removal_reason IN ('withdrawn', 'media_gone')
     AND (NEW.removal_reason IS DISTINCT FROM OLD.removal_reason OR (OLD.state = 'removed' AND NEW.state <> 'removed')) THEN
    RAISE EXCEPTION 'release_parts: a part taken back never goes out again' USING ERRCODE = 'restrict_violation';
  END IF;
  -- The job says where a part stands, it never rewrites what the agency said yes to.
  IF current_setting('app.job', true) = 'releases'
     AND (NEW.text IS DISTINCT FROM OLD.text OR NEW.at IS DISTINCT FROM OLD.at) THEN
    RAISE EXCEPTION 'release_parts: the job changes neither a text nor an hour' USING ERRCODE = 'restrict_violation';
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
