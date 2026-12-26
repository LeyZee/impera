-- ADR 0213. Additive. `connector_sends.via`: which way each send left. `sending_keys`: the second key of a platform, the
-- only one that writes to fans, sealed under its own label. Closed to the application role: row security forced without
-- any policy, every right revoked; the service role alone reads and writes it. The rights of each key as last read, and
-- until when an account is known to be written with the key.
CREATE TABLE "sending_keys" (
	"platform" text PRIMARY KEY NOT NULL,
	"key_ciphertext" "bytea" NOT NULL,
	"key_version" text NOT NULL,
	"rights" jsonb,
	"rights_read_at" timestamp with time zone,
	"saved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sending_keys_platform_check" CHECK ("sending_keys"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera'))
);
--> statement-breakpoint
ALTER TABLE "connector_sends" DROP CONSTRAINT "connector_sends_state_check";--> statement-breakpoint
ALTER TABLE "sales_feed_credentials" ADD COLUMN "rights" jsonb;--> statement-breakpoint
ALTER TABLE "sales_feed_credentials" ADD COLUMN "rights_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connector_sends" ADD COLUMN "via" text DEFAULT 'session' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_accounts" ADD COLUMN "key_sends_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connector_sends" ADD CONSTRAINT "connector_sends_via_check" CHECK ("connector_sends"."via" in ('session', 'key'));--> statement-breakpoint
ALTER TABLE "connector_sends" ADD CONSTRAINT "connector_sends_state_check" CHECK ("connector_sends"."state" in ('pending', 'sent', 'refused'));--> statement-breakpoint
ALTER TABLE "sending_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sending_keys" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave.
REVOKE ALL ON "sending_keys" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "sending_keys" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sending_keys" TO impera_service;--> statement-breakpoint
GRANT UPDATE ("key_sends_until") ON "platform_accounts" TO impera_service;
