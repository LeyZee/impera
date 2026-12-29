-- ADR 0205, « rangement ». Additive. `release_shelvings`: one row a photo or video Impera puts into her vault at Reveal,
-- written by the job before Reveal is asked.
CREATE TABLE "release_shelvings" (
	"media_asset_id" uuid NOT NULL,
	"platform_account_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"name" text NOT NULL,
	"step" text NOT NULL,
	"reason" text,
	"ref" text,
	"since" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_shelvings_pk" PRIMARY KEY("media_asset_id","platform_account_id"),
	CONSTRAINT "release_shelvings_step_check" CHECK ("release_shelvings"."step" in ('waiting', 'sending', 'adding', 'kept', 'failed')),
	CONSTRAINT "release_shelvings_reason_check" CHECK ("release_shelvings"."reason" in ('too_heavy', 'file_gone', 'refused', 'unconfirmed')),
	CONSTRAINT "release_shelvings_failed_check" CHECK (("release_shelvings"."step" = 'failed') = ("release_shelvings"."reason" is not null)),
	CONSTRAINT "release_shelvings_kept_check" CHECK (("release_shelvings"."step" = 'kept') = ("release_shelvings"."ref" is not null))
);
--> statement-breakpoint
ALTER TABLE "release_shelvings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_shelvings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "release_shelvings" ADD CONSTRAINT "release_shelvings_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_shelvings" ADD CONSTRAINT "release_shelvings_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_shelvings" ADD CONSTRAINT "release_shelvings_account_fk" FOREIGN KEY ("platform_account_id","creator_id") REFERENCES "public"."platform_accounts"("id","creator_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "preparing_read" ON "release_shelvings" AS PERMISSIVE FOR SELECT TO public USING ("release_shelvings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_insert" ON "release_shelvings" AS PERMISSIVE FOR INSERT TO public WITH CHECK ("release_shelvings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
CREATE POLICY "preparing_update" ON "release_shelvings" AS PERMISSIVE FOR UPDATE TO public USING ("release_shelvings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases') WITH CHECK ("release_shelvings"."creator_id" = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.job', true), '') = 'releases');--> statement-breakpoint
GRANT SELECT, INSERT ON "release_shelvings" TO nirvana_app;--> statement-breakpoint
GRANT UPDATE ("step", "reason", "ref", "since", "updated_at") ON "release_shelvings" TO nirvana_app;
