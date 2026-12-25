-- ADR 0177 § 1. Additive. Her X account connected by the owner: the agency's X application (`x_apps`, one row), the
-- account with its sealed tokens (`x_accounts`), one consent in progress (`x_connect_states`). All three closed to the
-- application role: row security forced without any policy, every right revoked.
CREATE TABLE "x_accounts" (
	"creator_id" uuid PRIMARY KEY NOT NULL,
	"account_ref" text NOT NULL,
	"username" text NOT NULL,
	"tokens_ciphertext" "bytea" NOT NULL,
	"key_version" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"connected_at" timestamp with time zone NOT NULL,
	"renewing_until" timestamp with time zone,
	"lost_at" timestamp with time zone,
	CONSTRAINT "x_accounts_account_ref_unique" UNIQUE("account_ref"),
	CONSTRAINT "x_accounts_account_ref_check" CHECK ("x_accounts"."account_ref" ~ '^[0-9]{1,19}$')
);
--> statement-breakpoint
ALTER TABLE "x_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "x_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "x_apps" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"client_id" text NOT NULL,
	"secret_ciphertext" "bytea" NOT NULL,
	"key_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "x_apps_singleton_check" CHECK ("x_apps"."singleton"),
	CONSTRAINT "x_apps_client_id_check" CHECK ("x_apps"."client_id" ~ '^[A-Za-z0-9_-]{10,100}$')
);
--> statement-breakpoint
ALTER TABLE "x_apps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "x_apps" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "x_connect_states" (
	"state_hash" text PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"verifier_ciphertext" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "x_connect_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "x_connect_states" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "x_accounts" ADD CONSTRAINT "x_accounts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "x_connect_states" ADD CONSTRAINT "x_connect_states_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- From nothing, whatever the default privileges gave.
REVOKE ALL ON "x_apps", "x_accounts", "x_connect_states" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "x_apps", "x_accounts", "x_connect_states" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "x_apps" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "x_accounts" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "x_connect_states" TO impera_service;
