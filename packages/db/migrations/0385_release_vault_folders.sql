CREATE TABLE "release_vault_folders" (
	"platform_account_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"model_id" text NOT NULL,
	"parent" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_vault_folders_pk" PRIMARY KEY("platform_account_id","model_id","parent","name"),
	CONSTRAINT "release_vault_folders_name_check" CHECK (char_length("release_vault_folders"."name") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "release_vault_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_vault_folders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_vault_folders" ADD CONSTRAINT "release_vault_folders_account_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_vault_folders" AS PERMISSIVE FOR SELECT TO public USING ("release_vault_folders"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_insert" ON "release_vault_folders" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("release_vault_folders"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
GRANT SELECT, INSERT ON "release_vault_folders" TO nirvana_app;
