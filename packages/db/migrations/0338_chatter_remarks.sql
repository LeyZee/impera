CREATE TABLE "chatter_remarks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"fault_code" text,
	"message_ids" uuid[] NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"earned_minor" integer,
	"currency" char(3),
	"decision" text NOT NULL,
	"decided_by" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chatter_remarks_kind_check" CHECK ("chatter_remarks"."kind" in ('fault', 'well_done')),
	CONSTRAINT "chatter_remarks_decision_check" CHECK ("chatter_remarks"."decision" in ('sent', 'withdrawn')),
	CONSTRAINT "chatter_remarks_currency_check" CHECK ("chatter_remarks"."currency" in ('EUR', 'USD')),
	CONSTRAINT "chatter_remarks_fault_check" CHECK (("chatter_remarks"."kind" = 'well_done' and "chatter_remarks"."fault_code" is null) or ("chatter_remarks"."kind" = 'fault' and ("chatter_remarks"."fault_code" is not null or "chatter_remarks"."decision" = 'withdrawn'))),
	CONSTRAINT "chatter_remarks_earned_check" CHECK (("chatter_remarks"."earned_minor" is null) = ("chatter_remarks"."currency" is null) and ("chatter_remarks"."earned_minor" is null or ("chatter_remarks"."earned_minor" >= 0 and "chatter_remarks"."kind" = 'well_done'))),
	CONSTRAINT "chatter_remarks_messages_check" CHECK (array_length("chatter_remarks"."message_ids", 1) between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "chatter_remarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chatter_fault_levels" ADD COLUMN "fan_feeling" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "chatter_fault_levels" ADD COLUMN "alternative" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "chatter_remarks" ADD CONSTRAINT "chatter_remarks_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_remarks" ADD CONSTRAINT "chatter_remarks_member_id_team_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."team_members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_remarks" ADD CONSTRAINT "chatter_remarks_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_remarks" ADD CONSTRAINT "chatter_remarks_fault_code_chatter_fault_levels_fault_code_fk" FOREIGN KEY ("fault_code") REFERENCES "public"."chatter_fault_levels"("fault_code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_remarks" ADD CONSTRAINT "chatter_remarks_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chatter_remarks" ADD CONSTRAINT "chatter_remarks_shift_creator_fk" FOREIGN KEY ("shift_id","creator_id") REFERENCES "public"."shifts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chatter_remarks_member_idx" ON "chatter_remarks" USING btree ("creator_id","member_id","occurred_at");--> statement-breakpoint
ALTER TABLE "chatter_fault_levels" ADD CONSTRAINT "chatter_fault_levels_feeling_check" CHECK (char_length("chatter_fault_levels"."fan_feeling") <= 600);--> statement-breakpoint
ALTER TABLE "chatter_fault_levels" ADD CONSTRAINT "chatter_fault_levels_alternative_check" CHECK (coalesce(array_length("chatter_fault_levels"."alternative", 1), 0) <= 3);--> statement-breakpoint
CREATE POLICY "owner_or_mine_read" ON "chatter_remarks" AS PERMISSIVE FOR SELECT TO public USING ("chatter_remarks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or ("chatter_remarks"."decision" = 'sent' and exists (select 1 from team_members m where m.id = "chatter_remarks"."member_id" and m.user_id = nullif(current_setting('app.user_id', true), '')))));--> statement-breakpoint
CREATE POLICY "owner_insert" ON "chatter_remarks" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("chatter_remarks"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner' and "chatter_remarks"."decided_by" = nullif(current_setting('app.user_id', true), '') and "chatter_remarks"."decided_at" = now());--> statement-breakpoint
-- The owner's decision on what the code saw of a shift (ADR 0170 §§ 42 and 46). Forced, so that even the table's owner
-- goes through RLS; decided once, never changed nor deleted. The service role has nothing to read here: closed to it.
ALTER TABLE "chatter_remarks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TRIGGER "chatter_remarks_append_only" BEFORE UPDATE OR DELETE ON "chatter_remarks"
  FOR EACH ROW EXECUTE FUNCTION "refuse_change"();--> statement-breakpoint
REVOKE ALL ON "chatter_remarks" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "chatter_remarks" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "chatter_remarks" TO nirvana_app;
