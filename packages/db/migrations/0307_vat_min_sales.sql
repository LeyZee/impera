-- L01-16 (Charles, 04/12): the owner's sample under which the VAT a platform read on a fortnight is said to rest on
-- too few sales. A nullable column with its check, no data touched. Numbered 0307 after 0306; Bilan sets it again at the final sync.
ALTER TABLE "scheduling_settings" ADD COLUMN "vat_min_sales" integer;--> statement-breakpoint
ALTER TABLE "scheduling_settings" ADD CONSTRAINT "scheduling_settings_vat_min_sales_check" CHECK ("scheduling_settings"."vat_min_sales" is null or "scheduling_settings"."vat_min_sales" between 1 and 10000);