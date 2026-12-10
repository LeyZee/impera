-- « Plus tard » in « À toi » (ADR 0188 § 4): the lines an account put aside, until when, three days at most (checked by
-- the route). Each account reads and writes its own rows only (own_rows, forced); the service role reads nothing (no job
-- reads them in lot 1: named in CLOSED). Provisional 0318 (Bilan, 10/12: 0314 to 0317 are promised); the merge order sets the final number.
CREATE TABLE "inbox_snoozes" (
	"user_id" text NOT NULL,
	"line_key" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_snoozes_user_id_line_key_pk" PRIMARY KEY("user_id","line_key"),
	CONSTRAINT "inbox_snoozes_key_check" CHECK ("inbox_snoozes"."line_key" ~ '^[A-Za-z0-9:._-]{1,160}$')
);
--> statement-breakpoint
ALTER TABLE "inbox_snoozes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inbox_snoozes" ADD CONSTRAINT "inbox_snoozes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbox_snoozes_user_until_idx" ON "inbox_snoozes" USING btree ("user_id","until");--> statement-breakpoint
CREATE POLICY "own_rows" ON "inbox_snoozes" AS PERMISSIVE FOR ALL TO public USING ("inbox_snoozes"."user_id" = nullif(current_setting('app.user_id', true), '')) WITH CHECK ("inbox_snoozes"."user_id" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
ALTER TABLE "inbox_snoozes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "inbox_snoozes" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "inbox_snoozes" TO nirvana_app;
