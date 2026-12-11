-- ADR 0194 § 1 (le bilan de la semaine du propriétaire): his weekly review, frozen once computed by the Monday job under an owner's member context. Read by an owner alone, closed to her account and to the service role, never updated nor deleted.
CREATE TABLE "owner_weekly_reviews" (
	"week" date PRIMARY KEY NOT NULL,
	"snapshot" jsonb NOT NULL,
	"computed_by" text NOT NULL,
	"computed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "owner_weekly_reviews_monday_check" CHECK (extract(isodow from "owner_weekly_reviews"."week") = 1),
	CONSTRAINT "owner_weekly_reviews_snapshot_check" CHECK (jsonb_typeof("owner_weekly_reviews"."snapshot") = 'object')
);
--> statement-breakpoint
ALTER TABLE "owner_weekly_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "owner_weekly_reviews" ADD CONSTRAINT "owner_weekly_reviews_computed_by_user_id_fk" FOREIGN KEY ("computed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "owner_read" ON "owner_weekly_reviews" AS PERMISSIVE FOR SELECT TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "owner_weekly_reviews" AS PERMISSIVE FOR INSERT TO public WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "owner_weekly_reviews"."computed_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "creator_closed" ON "owner_weekly_reviews" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');;--> statement-breakpoint
ALTER TABLE "owner_weekly_reviews" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "owner_weekly_reviews" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "owner_weekly_reviews" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "owner_weekly_reviews" TO nirvana_app;
