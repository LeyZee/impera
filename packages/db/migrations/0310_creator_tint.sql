-- Her tint (Charles, 04/12/2026): 1 to 8, the design system's `--nv-identity-*`, chosen by the owner on her sheet; null
-- until chosen. A nullable column and a check: no row rewritten, nothing read before is changed. Numbered 0310 after 0309
-- (04/12); Bilan sets it again at the final sync.
ALTER TABLE "creators" ADD COLUMN "tint" smallint;--> statement-breakpoint
ALTER TABLE "creators" ADD CONSTRAINT "creators_tint_check" CHECK ("creators"."tint" is null or "creators"."tint" between 1 and 8);