-- « Ton point du matin » (ADR 0202): whether an account has it, its hour, when a creator without a sale is flagged, and
-- the last brief read. Each account reads and writes its own row only (own_rows, forced); the service role reads
-- nothing: the job that rings reads it under the account's own context (named in CLOSED). Number provisional, given by
-- Bilan at the merge.
CREATE TABLE "morning_brief_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"hour" integer NOT NULL,
	"silent_from_days" integer,
	"seen_day" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "morning_brief_settings_hour_check" CHECK ("morning_brief_settings"."hour" between 0 and 23),
	CONSTRAINT "morning_brief_settings_silent_check" CHECK ("morning_brief_settings"."silent_from_days" between 1 and 7)
);
--> statement-breakpoint
ALTER TABLE "morning_brief_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "morning_brief_settings" ADD CONSTRAINT "morning_brief_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "own_rows" ON "morning_brief_settings" AS PERMISSIVE FOR ALL TO public USING ("morning_brief_settings"."user_id" = nullif(current_setting('app.user_id', true), '')) WITH CHECK ("morning_brief_settings"."user_id" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
ALTER TABLE "morning_brief_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "morning_brief_settings" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "morning_brief_settings" TO nirvana_app;
