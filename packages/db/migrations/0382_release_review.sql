ALTER TABLE "release_settings" ADD COLUMN "review_days" integer;--> statement-breakpoint
ALTER TABLE "release_settings" ADD COLUMN "quiet_days" integer;--> statement-breakpoint
ALTER TABLE "release_settings" ADD CONSTRAINT "release_settings_review_check" CHECK ("release_settings"."review_days" between 1 and 14 and "release_settings"."quiet_days" between 1 and 365);--> statement-breakpoint
-- The owner alone writes them (policies of 0360); the columns are granted one by one.
GRANT UPDATE ("review_days", "quiet_days") ON "release_settings" TO nirvana_app;
