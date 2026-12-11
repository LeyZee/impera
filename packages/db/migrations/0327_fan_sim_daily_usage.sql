-- ADR 0172 : compteur journalier des lancements, sans contenu ni identifiant de personne.
CREATE TABLE "fan_sim_daily_usage" (
	"day" date PRIMARY KEY NOT NULL,
	"starts" integer NOT NULL,
	CONSTRAINT "fan_sim_daily_usage_starts_check" CHECK ("fan_sim_daily_usage"."starts" > 0)
);
--> statement-breakpoint
ALTER TABLE "fan_sim_daily_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "owner_read" ON "fan_sim_daily_usage" AS PERMISSIVE FOR SELECT TO "nirvana_app" USING (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_insert" ON "fan_sim_daily_usage" AS PERMISSIVE FOR INSERT TO "nirvana_app" WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "owner_update" ON "fan_sim_daily_usage" AS PERMISSIVE FOR UPDATE TO "nirvana_app" USING (nullif(current_setting('app.team_scope', true), '') = 'owner') WITH CHECK (nullif(current_setting('app.team_scope', true), '') = 'owner');--> statement-breakpoint
CREATE POLICY "creator_closed" ON "fan_sim_daily_usage" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
ALTER TABLE "fan_sim_daily_usage" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_sim_daily_usage" FROM PUBLIC, nirvana_app, impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "fan_sim_daily_usage" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("starts") ON "fan_sim_daily_usage" TO nirvana_app;
