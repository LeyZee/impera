CREATE TABLE "engagement_mechanics_used" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creator_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"subject" text NOT NULL,
	"mechanics" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "engagement_mechanics_used_platform_check" CHECK ("engagement_mechanics_used"."platform" in ('instagram', 'reveal', 'telegram', 'x')),
	CONSTRAINT "engagement_mechanics_used_mechanics_check" CHECK (cardinality("engagement_mechanics_used"."mechanics") between 1 and 3 and "engagement_mechanics_used"."mechanics" <@ array['choice', 'you_decide', 'hot_take', 'deliberate_slip', 'hidden_detail', 'finish_sentence', 'rating', 'confession', 'cliffhanger', 'relatable', 'charm']::text[]),
	CONSTRAINT "engagement_mechanics_used_subject_check" CHECK (char_length("engagement_mechanics_used"."subject") between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "engagement_mechanics_used" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "engagement_mechanics_used" ADD CONSTRAINT "engagement_mechanics_used_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "engagement_mechanics_used_recent_idx" ON "engagement_mechanics_used" USING btree ("creator_id","platform","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "engagement_mechanics_used_subject_unique" ON "engagement_mechanics_used" USING btree ("creator_id","platform","subject");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "engagement_mechanics_used" AS PERMISSIVE FOR ALL TO public USING ("engagement_mechanics_used"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("engagement_mechanics_used"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "engagement_mechanics_used" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
ALTER TABLE "engagement_mechanics_used" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "engagement_mechanics_used" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "engagement_mechanics_used" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "engagement_mechanics_used" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "engagement_mechanics_used" TO impera_service;
