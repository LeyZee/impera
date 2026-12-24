-- Where a redirect link is placed names its network (ADR 0206 § 8): the bio, X, Threads and TikTok join the list. The
-- list only grows, no row is touched. Number provisional, given by Bilan at the merge.
ALTER TABLE "redirect_links" DROP CONSTRAINT "redirect_links_placement_check";--> statement-breakpoint
ALTER TABLE "redirect_links" ADD CONSTRAINT "redirect_links_placement_check" CHECK ("redirect_links"."placement" in ('bio', 'story_highlight', 'story_daily', 'x', 'threads', 'tiktok', 'telegram_channel', 'other_network'));
