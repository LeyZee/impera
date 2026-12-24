-- « Tes premiers messages » (Charles, « ok maquette » du 24/12/2026): she rereads what goes out in her name. Additive but
-- for one policy of `arrival_texts`, narrowed from closed to her to closed to her writes. Number provisional (Bilan).
CREATE TABLE "arrival_reads" (
	"creator_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"read_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "arrival_reads_creator_id_text_id_pk" PRIMARY KEY("creator_id","text_id")
);
--> statement-breakpoint
ALTER TABLE "arrival_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "arrival_reads" ADD CONSTRAINT "arrival_reads_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_reads" ADD CONSTRAINT "arrival_reads_text_id_arrival_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "public"."arrival_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "arrival_reads" ADD CONSTRAINT "arrival_reads_read_by_user_id_fk" FOREIGN KEY ("read_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
DROP POLICY "creator_closed" ON "arrival_texts" CASCADE;--> statement-breakpoint
CREATE POLICY "creator_no_insert" ON "arrival_texts" AS RESTRICTIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_read" ON "arrival_reads" AS PERMISSIVE FOR SELECT TO public USING ("arrival_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_insert" ON "arrival_reads" AS PERMISSIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) = 'creator' and "arrival_reads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and "arrival_reads"."read_by" = nullif(current_setting('app.user_id', true), '') and exists (select 1 from arrival_texts a where a.id = "arrival_reads"."text_id" and a.creator_id = "arrival_reads"."creator_id"));--> statement-breakpoint
-- Hers to add in her own account, never changed nor deleted; the service role only reads.
ALTER TABLE "arrival_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "arrival_reads" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "arrival_reads" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "arrival_reads" TO impera_service;
