-- ADR 0198 (Charles 10/12/2026, « Go, plan complet »): her memory of each fan, a memory per evening and the threads to take up again. Additive: two new tables under her tenant, read by the creator's account, written by the app, purged by the service role with his facts. Number provisional, given by Bilan at merge.
CREATE TABLE "fan_memories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"fan_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"from_message_id" uuid NOT NULL,
	"through_message_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"summary" text NOT NULL,
	"tone" text NOT NULL,
	"keywords" text[] NOT NULL,
	"prompt_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fan_memories_conversation_through_unique" UNIQUE("conversation_id","through_message_id"),
	CONSTRAINT "fan_memories_summary_check" CHECK (char_length("fan_memories"."summary") between 1 and 600),
	CONSTRAINT "fan_memories_tone_check" CHECK (char_length("fan_memories"."tone") <= 120),
	CONSTRAINT "fan_memories_keywords_check" CHECK (cardinality("fan_memories"."keywords") <= 8),
	CONSTRAINT "fan_memories_span_check" CHECK ("fan_memories"."started_at" <= "fan_memories"."ended_at")
);
--> statement-breakpoint
ALTER TABLE "fan_memories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fan_threads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"fan_id" uuid NOT NULL,
	"memory_id" uuid NOT NULL,
	"source_message_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"due_on" date,
	"expires_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_memory_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fan_threads_kind_check" CHECK ("fan_threads"."kind" in ('his_life', 'her_promise')),
	CONSTRAINT "fan_threads_text_check" CHECK (char_length("fan_threads"."text") between 1 and 200),
	CONSTRAINT "fan_threads_closed_check" CHECK (("fan_threads"."closed_at" is null) = ("fan_threads"."closed_by_memory_id" is null))
);
--> statement-breakpoint
ALTER TABLE "fan_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fan_memories" ADD CONSTRAINT "fan_memories_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_memories" ADD CONSTRAINT "fan_memories_fan_id_fans_id_fk" FOREIGN KEY ("fan_id") REFERENCES "public"."fans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_memories" ADD CONSTRAINT "fan_memories_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_memories" ADD CONSTRAINT "fan_memories_from_message_id_messages_id_fk" FOREIGN KEY ("from_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_memories" ADD CONSTRAINT "fan_memories_through_message_id_messages_id_fk" FOREIGN KEY ("through_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_threads" ADD CONSTRAINT "fan_threads_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_threads" ADD CONSTRAINT "fan_threads_fan_id_fans_id_fk" FOREIGN KEY ("fan_id") REFERENCES "public"."fans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_threads" ADD CONSTRAINT "fan_threads_memory_id_fan_memories_id_fk" FOREIGN KEY ("memory_id") REFERENCES "public"."fan_memories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_threads" ADD CONSTRAINT "fan_threads_source_message_id_messages_id_fk" FOREIGN KEY ("source_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_threads" ADD CONSTRAINT "fan_threads_closed_by_memory_id_fan_memories_id_fk" FOREIGN KEY ("closed_by_memory_id") REFERENCES "public"."fan_memories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fan_memories_fan_idx" ON "fan_memories" USING btree ("fan_id","ended_at");--> statement-breakpoint
CREATE INDEX "fan_threads_open_idx" ON "fan_threads" USING btree ("fan_id") WHERE "fan_threads"."closed_at" is null;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fan_memories" AS PERMISSIVE FOR ALL TO public USING ("fan_memories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fan_memories"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_no_insert" ON "fan_memories" AS RESTRICTIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "creator_no_update" ON "fan_memories" AS RESTRICTIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "creator_no_delete" ON "fan_memories" AS RESTRICTIVE FOR DELETE TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fan_threads" AS PERMISSIVE FOR ALL TO public USING ("fan_threads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fan_threads"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_no_insert" ON "fan_threads" AS RESTRICTIVE FOR INSERT TO public WITH CHECK (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "creator_no_update" ON "fan_threads" AS RESTRICTIVE FOR UPDATE TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "creator_no_delete" ON "fan_threads" AS RESTRICTIVE FOR DELETE TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
ALTER TABLE "fan_memories" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fan_threads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_memories" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "fan_memories" FROM impera_service;--> statement-breakpoint
REVOKE ALL ON "fan_threads" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "fan_threads" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "fan_memories" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "fan_threads" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, DELETE ON "fan_memories" TO impera_service;--> statement-breakpoint
GRANT SELECT, DELETE ON "fan_threads" TO impera_service;