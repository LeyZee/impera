-- ADR 0170 §§ 7 and 40 (lot 3 « Auteur »): the name the platform shows for who wrote an outbound message is kept on
-- the message (`messages.sender_label`, nullable, filled at ingestion and on a re-read of a message stored without it),
-- and the owner links a name to who it is (`sender_label_links`). Nothing is deduced: a name without exactly one link
-- leaves its messages unattributed. Nothing is dropped or rewritten.
CREATE TABLE "sender_label_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" text NOT NULL,
	"sender_label" text NOT NULL,
	"kind" text NOT NULL,
	"member_id" uuid,
	"linked_by" text NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sender_label_links_unique" UNIQUE NULLS NOT DISTINCT("platform","sender_label","kind","member_id"),
	CONSTRAINT "sender_label_links_platform_check" CHECK ("sender_label_links"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera')),
	CONSTRAINT "sender_label_links_kind_check" CHECK ("sender_label_links"."kind" in ('member', 'agent')),
	CONSTRAINT "sender_label_links_member_check" CHECK (("sender_label_links"."kind" = 'member') = ("sender_label_links"."member_id" is not null)),
	CONSTRAINT "sender_label_links_label_check" CHECK (char_length("sender_label_links"."sender_label") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "sender_label_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "sender_label" text;--> statement-breakpoint
ALTER TABLE "sender_label_links" ADD CONSTRAINT "sender_label_links_member_id_team_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."team_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sender_label_links" ADD CONSTRAINT "sender_label_links_linked_by_user_id_fk" FOREIGN KEY ("linked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_creator_sender_label_idx" ON "messages" USING btree ("creator_id","sender_label") WHERE "messages"."sender_label" is not null and "messages"."author" = 'human';--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_label_check" CHECK ("messages"."sender_label" is null or ("messages"."direction" = 'outbound' and char_length("messages"."sender_label") between 1 and 200));--> statement-breakpoint
CREATE POLICY "owner_reads" ON "sender_label_links" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_links" ON "sender_label_links" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "sender_label_links"."linked_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "owner_unlinks" ON "sender_label_links" AS PERMISSIVE FOR DELETE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
ALTER TABLE "sender_label_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- The name is the platform's, kept at ingestion: once set it never changes, whoever writes (a route, a job, a script).
-- Only a message stored without it may receive it, once, from a later read of the platform.
CREATE FUNCTION "keep_message_sender_label"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.sender_label IS NOT NULL AND NEW.sender_label IS DISTINCT FROM OLD.sender_label THEN
    RAISE EXCEPTION 'messages: an author name once kept never changes' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "messages_sender_label_kept" BEFORE UPDATE OF "sender_label" ON "messages"
  FOR EACH ROW EXECUTE FUNCTION "keep_message_sender_label"();--> statement-breakpoint
-- From nothing, whatever the default privileges of the base gave. A link is posed or removed, never changed.
REVOKE ALL ON "sender_label_links" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "sender_label_links" FROM impera_service;--> statement-breakpoint
-- Nothing to the service role: no job reads the links yet. The lot whose job attributes messages opens them read-only,
-- with its reason (service-role.integration.test.ts, CLOSED). Ingestion fills `messages.sender_label` under the
-- creator's tenant, with the grants `messages` already had: nothing new for it.
GRANT SELECT, INSERT, DELETE ON "sender_label_links" TO nirvana_app;
