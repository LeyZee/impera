CREATE TABLE "view_as_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"viewer_user_id" text NOT NULL,
	"target_user_id" text NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" text,
	CONSTRAINT "view_as_sessions_not_self_check" CHECK ("view_as_sessions"."viewer_user_id" <> "view_as_sessions"."target_user_id"),
	CONSTRAINT "view_as_sessions_length_check" CHECK ("view_as_sessions"."expires_at" > "view_as_sessions"."opened_at" and "view_as_sessions"."expires_at" <= "view_as_sessions"."opened_at" + make_interval(mins => 60)),
	CONSTRAINT "view_as_sessions_end_check" CHECK (("view_as_sessions"."ended_at" is null) = ("view_as_sessions"."ended_by" is null)),
	CONSTRAINT "view_as_sessions_ended_by_check" CHECK ("view_as_sessions"."ended_by" in ('left', 'expired', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "view_as_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"minutes" integer NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "view_as_settings_singleton_check" CHECK ("view_as_settings"."singleton"),
	CONSTRAINT "view_as_settings_minutes_check" CHECK ("view_as_settings"."minutes" between 5 and 60)
);
--> statement-breakpoint
ALTER TABLE "view_as_sessions" ADD CONSTRAINT "view_as_sessions_viewer_user_id_user_id_fk" FOREIGN KEY ("viewer_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "view_as_sessions" ADD CONSTRAINT "view_as_sessions_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "view_as_settings" ADD CONSTRAINT "view_as_settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "view_as_sessions_open_unique" ON "view_as_sessions" USING btree ("session_id") WHERE "view_as_sessions"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "view_as_sessions_target_opened_idx" ON "view_as_sessions" USING btree ("target_user_id","opened_at");--> statement-breakpoint
ALTER TABLE "view_as_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "view_as_sessions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "view_as_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "view_as_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave: the app role never reaches them, the service role never deletes.
REVOKE ALL ON "view_as_sessions" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "view_as_sessions" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "view_as_sessions" TO impera_service;--> statement-breakpoint
-- Its end only: who looked, at whose screen and until when never change once written.
GRANT UPDATE ("ended_at", "ended_by") ON "view_as_sessions" TO impera_service;--> statement-breakpoint
REVOKE ALL ON "view_as_settings" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "view_as_settings" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "view_as_settings" TO impera_service;--> statement-breakpoint
GRANT UPDATE ("minutes", "updated_by", "updated_at") ON "view_as_settings" TO impera_service;
