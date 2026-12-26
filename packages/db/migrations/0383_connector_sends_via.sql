ALTER TABLE "connector_sends" DROP CONSTRAINT "connector_sends_state_check";--> statement-breakpoint
ALTER TABLE "connector_sends" ADD COLUMN "via" text DEFAULT 'session' NOT NULL;--> statement-breakpoint
ALTER TABLE "connector_sends" ADD CONSTRAINT "connector_sends_via_check" CHECK ("connector_sends"."via" in ('session', 'key'));--> statement-breakpoint
ALTER TABLE "connector_sends" ADD CONSTRAINT "connector_sends_state_check" CHECK ("connector_sends"."state" in ('pending', 'sent', 'refused'));