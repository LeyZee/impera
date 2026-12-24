CREATE TABLE "telegram_arrivals" (
	"invite_id" uuid NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"joined" integer NOT NULL,
	CONSTRAINT "telegram_arrivals_invite_id_hour_pk" PRIMARY KEY("invite_id","hour"),
	CONSTRAINT "telegram_arrivals_joined_check" CHECK ("telegram_arrivals"."joined" > 0)
);
--> statement-breakpoint
CREATE TABLE "telegram_invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"chat_id" uuid NOT NULL,
	"place" text NOT NULL,
	"address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_invites_chat_place_unique" UNIQUE("chat_id","place"),
	CONSTRAINT "telegram_invites_address_unique" UNIQUE("address"),
	CONSTRAINT "telegram_invites_place_check" CHECK ("telegram_invites"."place" in ('bio', 'story_highlight', 'story_daily', 'x', 'threads', 'tiktok', 'telegram_channel', 'other_network'))
);
--> statement-breakpoint
ALTER TABLE "telegram_arrivals" ADD CONSTRAINT "telegram_arrivals_invite_id_telegram_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."telegram_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_invites" ADD CONSTRAINT "telegram_invites_chat_id_telegram_chats_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."telegram_chats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- ADR 0206 § 9: agency data like `telegram_channels`: RLS forced without a policy, closed to the application role.
ALTER TABLE "telegram_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_invites" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_arrivals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "telegram_arrivals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "telegram_invites", "telegram_arrivals" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "telegram_invites", "telegram_arrivals" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT ON "telegram_invites" TO impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "telegram_arrivals" TO impera_service;
