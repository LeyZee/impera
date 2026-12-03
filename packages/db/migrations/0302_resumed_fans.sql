-- « Fan repris » (03/12/2026): a fan whose conversation existed before Impera first read her account was followed by
-- people first, and his seniority is not his first message Impera holds. Three nullable columns on `fans` (his seniority
-- as the platform gives it, the verdict, when it was read: one read per fan) and the account's first read. Number 0302,
-- assigned by Bilan. Additive: no row is removed, no column changes type.
-- The row policies of "fans" and "platform_accounts" apply as they are (her creator only; a creator account never writes
-- them); the column grants below say explicitly that the application role reads and writes them, as 0273 did.
ALTER TABLE "fans" ADD COLUMN "platform_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "fans" ADD COLUMN "resumed" boolean;--> statement-breakpoint
ALTER TABLE "fans" ADD COLUMN "seniority_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_accounts" ADD COLUMN "first_poll_at" timestamp with time zone;--> statement-breakpoint
GRANT SELECT ("platform_since", "resumed", "seniority_read_at") ON "fans" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("platform_since", "resumed", "seniority_read_at") ON "fans" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ("first_poll_at") ON "platform_accounts" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("first_poll_at") ON "platform_accounts" TO nirvana_app;--> statement-breakpoint
-- An account already read: its first read is when Impera stored its first message, the closest trace of its first
-- poll; one read but with no message stored yet takes its creation. A second run changes nothing.
UPDATE "platform_accounts" a SET "first_poll_at" = coalesce(
  (SELECT min(m."created_at") FROM "messages" m WHERE m."platform_account_id" = a."id"),
  a."created_at"
) WHERE a."last_poll_at" IS NOT NULL AND a."first_poll_at" IS NULL;
