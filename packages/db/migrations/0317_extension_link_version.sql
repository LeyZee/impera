-- La version de l'extension de chaque membre, dite par sa liaison (Charles 06/12 : la voir dans Équipe), et quand.
-- Colonnes nullables sans défaut, table hors RLS lue par withAdmin seulement (0100). Numéro 0317 provisoire (Bilan).
ALTER TABLE "extension_links" ADD COLUMN "extension_version" text;--> statement-breakpoint
ALTER TABLE "extension_links" ADD COLUMN "version_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "extension_links" ADD CONSTRAINT "extension_links_version_check" CHECK ("extension_links"."extension_version" is null or "extension_links"."extension_version" ~ '^[0-9]{1,4}([.][0-9]{1,4}){0,3}$');