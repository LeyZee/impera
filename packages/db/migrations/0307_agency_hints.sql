-- The agency's words for the moments code recognises (ADR 0185), kept with its base style (ADR 0173): a column added,
-- nothing removed. The table's grants cover it (SELECT, INSERT to the app, SELECT to the service). Number 0307
-- given by Bilan (04/12), after 0304, 0305 and 0306.
ALTER TABLE "agency_styles" ADD COLUMN "hints" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "agency_styles" ADD CONSTRAINT "agency_styles_hints_check" CHECK (jsonb_typeof("agency_styles"."hints") = 'object');
