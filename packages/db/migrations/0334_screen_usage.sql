-- What the owner opens (ADR 0200): how many times a day each screen, by its route's pattern, and whether it is counted.
-- Each account reads and writes its own rows only (own_rows, forced); the service role reads nothing (no job reads them:
-- named in CLOSED). Number provisional, given by Bilan at the merge.
CREATE TABLE "screen_opens" (
	"user_id" text NOT NULL,
	"screen" text NOT NULL,
	"day" date NOT NULL,
	"opens" integer NOT NULL,
	CONSTRAINT "screen_opens_user_id_screen_day_pk" PRIMARY KEY("user_id","screen","day"),
	CONSTRAINT "screen_opens_screen_check" CHECK ("screen_opens"."screen" ~ '^/[A-Za-z$/-]{0,80}$'),
	CONSTRAINT "screen_opens_opens_check" CHECK ("screen_opens"."opens" > 0)
);
--> statement-breakpoint
ALTER TABLE "screen_opens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "screen_usage_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "screen_usage_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "screen_opens" ADD CONSTRAINT "screen_opens_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screen_usage_settings" ADD CONSTRAINT "screen_usage_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "own_rows" ON "screen_opens" AS PERMISSIVE FOR ALL TO public USING ("screen_opens"."user_id" = nullif(current_setting('app.user_id', true), '')) WITH CHECK ("screen_opens"."user_id" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
CREATE POLICY "own_rows" ON "screen_usage_settings" AS PERMISSIVE FOR ALL TO public USING ("screen_usage_settings"."user_id" = nullif(current_setting('app.user_id', true), '')) WITH CHECK ("screen_usage_settings"."user_id" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
ALTER TABLE "screen_opens" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "screen_usage_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "screen_opens", "screen_usage_settings" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "screen_opens", "screen_usage_settings" TO nirvana_app;
