-- 0290_session_reminder again, written so it changes nothing where 0290 ran. Drizzle applies only the migrations newer
-- than the last one it recorded: a base whose journal already held a later migration skipped 0290, and the daily
-- reminder to reconnect the AI's sessions read a column that was not there (OPS-25).
ALTER TABLE "scheduling_settings" ADD COLUMN IF NOT EXISTS "session_reminder_minute" integer DEFAULT 1080 NOT NULL;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'scheduling_settings_session_reminder_check') THEN
    ALTER TABLE "scheduling_settings" ADD CONSTRAINT "scheduling_settings_session_reminder_check" CHECK ("scheduling_settings"."session_reminder_minute" between 0 and 1439);
  END IF;
END $$;
