-- 0290_session_reminder again, written so it changes nothing where 0290 ran. Drizzle applies only the migrations newer
-- than the last one it recorded: a base whose journal already held a later migration skipped 0290, and the daily
-- reminder to reconnect the AI's sessions read a column that was not there (OPS-25).
ALTER TABLE "scheduling_settings" ADD COLUMN IF NOT EXISTS "session_reminder_minute" integer DEFAULT 1080 NOT NULL;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'scheduling_settings_session_reminder_check') THEN
    ALTER TABLE "scheduling_settings" ADD CONSTRAINT "scheduling_settings_session_reminder_check" CHECK ("scheduling_settings"."session_reminder_minute" between 0 and 1439);
  END IF;
END $$;
--> statement-breakpoint
-- The same base also ran a migration that is not in this repository: it widened the invoice copies' provider check.
-- Put back the check the schema declares (the table held no copy when this was written).
ALTER TABLE "invoice_pdf_copies" DROP CONSTRAINT IF EXISTS "invoice_pdf_copies_provider_check";--> statement-breakpoint
ALTER TABLE "invoice_pdf_copies" ADD CONSTRAINT "invoice_pdf_copies_provider_check" CHECK ("invoice_pdf_copies"."provider" = 'ovhcloud');
