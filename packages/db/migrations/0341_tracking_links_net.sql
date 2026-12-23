-- ADR 0177 § 6, avenant of 24/12/2026: the net of a tracking link (agency plus creator, without VAT nor commission),
-- beside its amount; null while the platform does not give it.
ALTER TABLE "platform_tracking_link_days" ADD COLUMN "revenue_net" integer;--> statement-breakpoint
ALTER TABLE "platform_tracking_links" ADD COLUMN "revenue_net" integer;--> statement-breakpoint
ALTER TABLE "platform_tracking_link_days" ADD CONSTRAINT "platform_tracking_link_days_net_check" CHECK ("platform_tracking_link_days"."revenue_net" >= 0);--> statement-breakpoint
ALTER TABLE "platform_tracking_links" ADD CONSTRAINT "platform_tracking_links_net_check" CHECK ("platform_tracking_links"."revenue_net" >= 0);--> statement-breakpoint
-- The hourly upsert writes the net over the last reading, as the other totals (0299 grants columns one by one).
GRANT UPDATE ("revenue_net") ON "platform_tracking_links" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("revenue_net") ON "platform_tracking_link_days" TO nirvana_app;
