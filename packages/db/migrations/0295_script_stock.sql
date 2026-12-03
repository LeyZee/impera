ALTER TABLE "script_cadences" ADD COLUMN "stock_floor" smallint;--> statement-breakpoint
ALTER TABLE "script_cadences" ADD COLUMN "stock_share" smallint;--> statement-breakpoint
ALTER TABLE "script_cadences" ADD COLUMN "stock_active" integer;--> statement-breakpoint
ALTER TABLE "script_cadences" ADD COLUMN "stock_short" integer;--> statement-breakpoint
ALTER TABLE "script_cadences" ADD COLUMN "stock_playable" integer;--> statement-breakpoint
ALTER TABLE "script_cadences" ADD COLUMN "stock_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "script_cadences" ADD CONSTRAINT "script_cadences_stock_floor_check" CHECK ("script_cadences"."stock_floor" between 1 and 10);--> statement-breakpoint
ALTER TABLE "script_cadences" ADD CONSTRAINT "script_cadences_stock_share_check" CHECK ("script_cadences"."stock_share" between 1 and 100);--> statement-breakpoint
ALTER TABLE "script_cadences" ADD CONSTRAINT "script_cadences_stock_check" CHECK (("script_cadences"."stock_checked_at" is null) = ("script_cadences"."stock_active" is null)
        and ("script_cadences"."stock_checked_at" is null) = ("script_cadences"."stock_short" is null)
        and ("script_cadences"."stock_checked_at" is null) = ("script_cadences"."stock_playable" is null)
        and ("script_cadences"."stock_short" is null or "script_cadences"."stock_short" between 0 and "script_cadences"."stock_active")
        and ("script_cadences"."stock_playable" is null or "script_cadences"."stock_playable" >= 0));