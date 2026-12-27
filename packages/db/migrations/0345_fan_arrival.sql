-- « L'arrivée d'un fan » (Charles, « ok maquette » du 24/12/2026): what a new subscriber receives, one row per version of
-- a text the agency pastes in the platform. Additive. Number provisional, given by Bilan at the merge.
CREATE TABLE "arrival_texts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"slot" text NOT NULL,
	"texts" text[] NOT NULL,
	"media" text NOT NULL,
	"media_seconds" integer,
	"delay_seconds" integer,
	"pasted" boolean NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "arrival_texts_slot_check" CHECK ("arrival_texts"."slot" in ('profile', 'openers', 'welcome_1', 'welcome_2', 'welcome_3')),
	CONSTRAINT "arrival_texts_media_check" CHECK ("arrival_texts"."media" in ('none', 'photo', 'video', 'voice')),
	CONSTRAINT "arrival_texts_texts_check" CHECK (cardinality("arrival_texts"."texts") <= 5 and ("arrival_texts"."slot" = 'openers' or cardinality("arrival_texts"."texts") <= 1)),
	CONSTRAINT "arrival_texts_media_seconds_check" CHECK ("arrival_texts"."media_seconds" between 1 and 600),
	CONSTRAINT "arrival_texts_delay_seconds_check" CHECK ("arrival_texts"."delay_seconds" between 0 and 86400)
);
--> statement-breakpoint
ALTER TABLE "arrival_texts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "arrival_texts" ADD CONSTRAINT "arrival_texts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_texts" ADD CONSTRAINT "arrival_texts_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arrival_texts_creator_created_idx" ON "arrival_texts" USING btree ("creator_id","created_at");--> statement-breakpoint
CREATE POLICY "creator_closed" ON "arrival_texts" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_read" ON "arrival_texts" AS PERMISSIVE FOR SELECT TO public USING ("arrival_texts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "agency_insert" ON "arrival_texts" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("arrival_texts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "arrival_texts"."created_by" = nullif(current_setting('app.user_id', true), '') and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "arrival_texts"."creator_id" = any(u.creator_ids)))));--> statement-breakpoint
-- Read inside her tenant, added by the owner or an active manager of hers, never changed nor deleted; the service role
-- only reads.
ALTER TABLE "arrival_texts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "arrival_texts" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "arrival_texts" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "arrival_texts" TO impera_service;
