-- ADR 0193 § 2 (coupures tracées): the owner's verdicts on Lyah's cuts, append-only (SELECT, INSERT), the owner's alone, closed to her own account and to the service role.
CREATE TABLE "cut_verdicts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"cut_kind" text NOT NULL,
	"source_id" uuid NOT NULL,
	"verdict" text NOT NULL,
	"decided_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cut_verdicts_cut_kind_check" CHECK ("cut_verdicts"."cut_kind" in ('handoff', 'care', 'flag', 'retry')),
	CONSTRAINT "cut_verdicts_verdict_check" CHECK ("cut_verdicts"."verdict" in ('dumb', 'right'))
);
--> statement-breakpoint
ALTER TABLE "cut_verdicts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cut_verdicts" ADD CONSTRAINT "cut_verdicts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cut_verdicts" ADD CONSTRAINT "cut_verdicts_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cut_verdicts_cut_idx" ON "cut_verdicts" USING btree ("creator_id","cut_kind","source_id","created_at");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "cut_verdicts" AS PERMISSIVE FOR ALL TO public USING ("cut_verdicts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("cut_verdicts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "cut_verdicts" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
CREATE POLICY "owner_only" ON "cut_verdicts" AS RESTRICTIVE FOR ALL TO public USING (nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner' and "cut_verdicts"."decided_by" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
ALTER TABLE "cut_verdicts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "cut_verdicts" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "cut_verdicts" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "cut_verdicts" TO nirvana_app;
