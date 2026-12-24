ALTER TABLE "platform_accounts" ADD COLUMN "arrival_seen" jsonb;--> statement-breakpoint
ALTER TABLE "platform_accounts" ADD COLUMN "arrival_seen_at" timestamp with time zone;