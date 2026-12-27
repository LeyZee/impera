CREATE TABLE "fan_platform_presence" (
	"fan_id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"blocked" boolean NOT NULL,
	"last_online_at" timestamp with time zone,
	"read_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fan_platform_presence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fan_platform_presence" ADD CONSTRAINT "fan_platform_presence_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fan_platform_presence" ADD CONSTRAINT "fan_platform_presence_fan_fk" FOREIGN KEY ("fan_id","creator_id") REFERENCES "public"."fans"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fan_platform_presence" AS PERMISSIVE FOR ALL TO public USING ("fan_platform_presence"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fan_platform_presence"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "fan_platform_presence" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
ALTER TABLE "fan_platform_presence" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fan_platform_presence" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "fan_platform_presence" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "fan_platform_presence" TO nirvana_app;--> statement-breakpoint
GRANT SELECT, DELETE ON "fan_platform_presence" TO impera_service;
