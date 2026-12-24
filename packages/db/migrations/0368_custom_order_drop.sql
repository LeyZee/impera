-- ADR 0159, audit des workflows du 24/12/2026: a drop of hers may answer a fan's paid order (`custom_order`), bound to it
-- for good. Additive: no drop has one yet. One live drop per order; withdrawn (« À refaire »), the order is hers again.
-- The guard of a drop's changes also holds its order, as it holds its request, for every role. Number provisional,
-- Bilan renumbers.
ALTER TABLE "content_drops" DROP CONSTRAINT "content_drops_category_check";--> statement-breakpoint
ALTER TABLE "content_drops" DROP CONSTRAINT "content_drops_corrected_from_check";--> statement-breakpoint
ALTER TABLE "content_drops" ADD COLUMN "custom_order_id" uuid;--> statement-breakpoint
ALTER TABLE "custom_orders" ADD CONSTRAINT "custom_orders_creator_unique" UNIQUE("id","creator_id");--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_custom_order_fk" FOREIGN KEY ("custom_order_id","creator_id") REFERENCES "public"."custom_orders"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_drops_custom_order_live_unique" ON "content_drops" USING btree ("custom_order_id") WHERE "content_drops"."custom_order_id" is not null and "content_drops"."state" <> 'withdrawn';--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_custom_order_check" CHECK (("content_drops"."category" = 'custom_order') = ("content_drops"."custom_order_id" is not null)
        and ("content_drops"."custom_order_id" is null or "content_drops"."request_id" is null));--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_category_check" CHECK ("content_drops"."category" in ('feed_shoot', 'feed_video', 'script', 'mass_dm', 'reveal_story', 'instagram_story', 'instagram_reel', 'instagram_post', 'telegram_post', 'whale_gift', 'voice_beep', 'voice_real', 'sale_video', 'custom_order'));--> statement-breakpoint
ALTER TABLE "content_drops" ADD CONSTRAINT "content_drops_corrected_from_check" CHECK ("content_drops"."corrected_from" in ('feed_shoot', 'feed_video', 'script', 'mass_dm', 'reveal_story', 'instagram_story', 'instagram_reel', 'instagram_post', 'telegram_post', 'whale_gift', 'voice_beep', 'voice_real', 'sale_video', 'custom_order'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION "guard_content_drop_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."id" IS DISTINCT FROM OLD."id" OR NEW."creator_id" IS DISTINCT FROM OLD."creator_id"
     OR NEW."created_by" IS DISTINCT FROM OLD."created_by" OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
     OR NEW."request_id" IS DISTINCT FROM OLD."request_id"
     OR NEW."custom_order_id" IS DISTINCT FROM OLD."custom_order_id" OR OLD."state" = 'withdrawn' THEN
    RAISE EXCEPTION 'this change to a content drop is refused (CR-06)' USING ERRCODE = 'restrict_violation';
  END IF;
  IF current_setting('app.account_role', true) = 'creator'
     AND (NEW."category" IS DISTINCT FROM OLD."category" OR NEW."corrected_from" IS DISTINCT FROM OLD."corrected_from"
       OR NEW."corrected_by" IS DISTINCT FROM OLD."corrected_by" OR NEW."corrected_at" IS DISTINCT FROM OLD."corrected_at"
       OR NEW."sentence" IS DISTINCT FROM OLD."sentence" OR NEW."blocked_reason" IS DISTINCT FROM OLD."blocked_reason") THEN
    RAISE EXCEPTION 'a creator only withdraws her drop (CR-06)' USING ERRCODE = 'restrict_violation';
  END IF;
  IF nullif(current_setting('app.team_scope', true), '') IS NOT NULL
     AND NEW."state" IS DISTINCT FROM OLD."state" AND NEW."state" <> 'withdrawn' THEN
    RAISE EXCEPTION 'the team only withdraws a drop, the job moves its states (CR-06)' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;
