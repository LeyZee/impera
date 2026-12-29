CREATE TABLE "fans_online_counts" (
	"platform_account_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"online" integer,
	CONSTRAINT "fans_online_counts_pk" PRIMARY KEY("creator_id","at","platform_account_id"),
	CONSTRAINT "fans_online_counts_online_check" CHECK ("fans_online_counts"."online" >= 0)
);--> statement-breakpoint
ALTER TABLE "fans_online_counts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fans_online_counts" ADD CONSTRAINT "fans_online_counts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fans_online_counts" ADD CONSTRAINT "fans_online_counts_account_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "fans_online_counts" AS PERMISSIVE FOR ALL TO public USING ("fans_online_counts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid) WITH CHECK ("fans_online_counts"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "creator_closed" ON "fans_online_counts" AS RESTRICTIVE FOR ALL TO public USING (current_setting('app.account_role', true) is distinct from 'creator');--> statement-breakpoint
ALTER TABLE "fans_online_counts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "fans_online_counts" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "fans_online_counts" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "fans_online_counts" TO nirvana_app;--> statement-breakpoint
GRANT SELECT ON "fans_online_counts" TO impera_service;
