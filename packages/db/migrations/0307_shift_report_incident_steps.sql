CREATE TABLE "shift_report_incident_steps" (
	"shift_report_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"step" text NOT NULL,
	"said_by" text NOT NULL,
	"said_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shift_report_incident_steps_shift_report_id_step_pk" PRIMARY KEY("shift_report_id","step"),
	CONSTRAINT "shift_report_incident_steps_step_check" CHECK ("shift_report_incident_steps"."step" in ('seen', 'resolved'))
);
--> statement-breakpoint
ALTER TABLE "shift_report_incident_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift_report_incident_steps" ADD CONSTRAINT "shift_report_incident_steps_shift_report_id_shift_reports_id_fk" FOREIGN KEY ("shift_report_id") REFERENCES "public"."shift_reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_report_incident_steps" ADD CONSTRAINT "shift_report_incident_steps_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_report_incident_steps" ADD CONSTRAINT "shift_report_incident_steps_said_by_user_id_fk" FOREIGN KEY ("said_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "report_read" ON "shift_report_incident_steps" AS PERMISSIVE FOR SELECT TO public USING ("shift_report_incident_steps"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and exists (select 1 from shift_reports r where r.id = "shift_report_incident_steps"."shift_report_id"));--> statement-breakpoint
CREATE POLICY "agency_insert" ON "shift_report_incident_steps" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("shift_report_incident_steps"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and (nullif(current_setting('app.team_scope', true), '') = 'owner' or (nullif(current_setting('app.team_scope', true), '') = 'agency' and exists (select 1 from "user" u where u.id = nullif(current_setting('app.user_id', true), '') and "shift_report_incident_steps"."creator_id" = any(u.creator_ids)))) and "shift_report_incident_steps"."said_by" = nullif(current_setting('app.user_id', true), '') and "shift_report_incident_steps"."said_at" = now() and exists (select 1 from shift_reports r where r.id = "shift_report_incident_steps"."shift_report_id" and r.creator_id = "shift_report_incident_steps"."creator_id" and r.corrects_id is null and r.incident is not null and not exists (select 1 from team_members m where m.id = r.member_id and m.user_id = nullif(current_setting('app.user_id', true), ''))));--> statement-breakpoint
-- The follow-up of an incident of the end-of-shift report (recette L08-A01), as 0274 for the mini feedback: « Vu »,
-- « Réglé », each once, never undone nor deleted. Forced, so that even the table's owner goes through RLS.
ALTER TABLE "shift_report_incident_steps" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TRIGGER "shift_report_incident_steps_append_only" BEFORE UPDATE OR DELETE ON "shift_report_incident_steps"
  FOR EACH ROW EXECUTE FUNCTION "refuse_change"();--> statement-breakpoint
-- From nothing, whatever the default privileges of the base gave (a TRUNCATE would pass the RLS and the trigger).
REVOKE ALL ON "shift_report_incident_steps" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "shift_report_incident_steps" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "shift_report_incident_steps" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "shift_report_incident_steps" TO impera_service;
