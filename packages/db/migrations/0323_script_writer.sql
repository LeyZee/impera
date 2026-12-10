-- « Écrire les textes » (ADR 0100): the agency's way of writing a script's texts, and the purpose of its calls.
-- Adds a column with a default and widens a check: no row changes. Provisional number 0323 from Bilan, regenerated at its turn.
ALTER TABLE "llm_calls" DROP CONSTRAINT "llm_calls_purpose_check";--> statement-breakpoint
ALTER TABLE "agency_styles" ADD COLUMN "script_style" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "agency_styles" ADD CONSTRAINT "agency_styles_script_style_check" CHECK (char_length("agency_styles"."script_style") <= 8000);--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_purpose_check" CHECK ("llm_calls"."purpose" in ('chatting', 'trend_watch', 'probe', 'instagram_comment', 'media', 'telegram', 'instagram_caption', 'script_writer'));