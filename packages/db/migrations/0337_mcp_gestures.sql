-- MCP lot b, first part (ADR 0026 § 8, ADR 0105): the gestures of an agent by their idempotency key, and an access stopped by
-- the server after a burst; a suggestion a connected agent wrote says so, for good (no UPDATE grant on it).
CREATE TABLE "mcp_gestures" (
	"grant_id" uuid NOT NULL,
	"key" text NOT NULL,
	"tool" text NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" jsonb,
	"answered_at" timestamp with time zone,
	CONSTRAINT "mcp_gestures_grant_id_key_pk" PRIMARY KEY("grant_id","key"),
	CONSTRAINT "mcp_gestures_key_check" CHECK ("mcp_gestures"."key" ~ '^[A-Za-z0-9_-]{8,80}$'),
	CONSTRAINT "mcp_gestures_fingerprint_check" CHECK ("mcp_gestures"."fingerprint" ~ '^[A-Za-z0-9_-]{43}$'),
	CONSTRAINT "mcp_gestures_answer_check" CHECK (("mcp_gestures"."answer" is null) = ("mcp_gestures"."answered_at" is null))
);
--> statement-breakpoint
ALTER TABLE "mcp_gestures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "creator_suggestions" ADD COLUMN "by_agent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "mcp_grants" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mcp_gestures" ADD CONSTRAINT "mcp_gestures_grant_id_mcp_grants_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."mcp_grants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "owner_read" ON "mcp_gestures" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "mcp_gestures" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_update" ON "mcp_gestures" AS PERMISSIVE FOR UPDATE TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "creator_closed" ON "mcp_gestures" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator'); --> statement-breakpoint
-- Written by hand. Drizzle does not write what follows.
ALTER TABLE "mcp_gestures" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing: the app adds a gesture and writes its answer; nobody changes its key, its tool nor its arguments, and
-- nobody deletes one. The service role has no right on it.
REVOKE ALL ON "mcp_gestures" FROM nirvana_app, impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "mcp_gestures" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("answer", "answered_at") ON "mcp_gestures" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("suspended_at") ON "mcp_grants" TO nirvana_app;--> statement-breakpoint
-- An answer is written once: the same key always gives the same one.
CREATE FUNCTION "refuse_mcp_gesture_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."answered_at" IS NOT NULL THEN
    RAISE EXCEPTION 'this change to mcp_gestures is refused: an answer is written once'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "mcp_gestures_guarded" BEFORE UPDATE ON "mcp_gestures"
  FOR EACH ROW EXECUTE FUNCTION "refuse_mcp_gesture_change"();--> statement-breakpoint
-- A suspension is for good, like a revocation.
CREATE FUNCTION "refuse_mcp_grant_unsuspend"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."suspended_at" IS NOT NULL AND NEW."suspended_at" IS DISTINCT FROM OLD."suspended_at" THEN
    RAISE EXCEPTION 'this change to mcp_grants is refused: a suspended access stays suspended'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "mcp_grants_suspension_guarded" BEFORE UPDATE ON "mcp_grants"
  FOR EACH ROW EXECUTE FUNCTION "refuse_mcp_grant_unsuspend"();
