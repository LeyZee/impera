-- ADR 0170 § 53: the owner may set a name on messages aside (`none`): nobody to review, no longer asked about. The closed
-- list of a link's kinds gains one value; no row is rewritten nor dropped.
ALTER TABLE "sender_label_links" DROP CONSTRAINT "sender_label_links_kind_check";--> statement-breakpoint
ALTER TABLE "sender_label_links" ADD CONSTRAINT "sender_label_links_kind_check" CHECK ("sender_label_links"."kind" in ('member', 'agent', 'none'));