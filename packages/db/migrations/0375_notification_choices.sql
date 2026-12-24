-- A creator's notifications (ADR 0042 § 7 and ADR 0202, amended): what rings of her sales, the discretion of a locked
-- screen, a pause and the last reading of her list, each account its own row only (own_rows, forced), nothing for the
-- service role; « Ton matin » among the reasons; and the rest of the words sent, beside their title. Number provisional,
-- given by Bilan at the merge.
CREATE TABLE "notification_choices" (
	"user_id" text PRIMARY KEY NOT NULL,
	"sales" text,
	"big_sale_minor" integer,
	"discreet" boolean DEFAULT false NOT NULL,
	"paused_until" timestamp with time zone,
	"inbox_seen_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_choices_sales_check" CHECK ("notification_choices"."sales" in ('all', 'first', 'none')),
	CONSTRAINT "notification_choices_big_sale_check" CHECK ("notification_choices"."big_sale_minor" between 1 and 1000000)
);
--> statement-breakpoint
ALTER TABLE "notification_choices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_deliveries" DROP CONSTRAINT "notification_deliveries_reason_check";--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "notification_choices" ADD CONSTRAINT "notification_choices_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_reason_check" CHECK ("notification_deliveries"."reason" in ('sale', 'own_shift_start', 'own_shift_end', 'reminder', 'routine', 'streak', 'team', 'agency_share', 'creator_alert', 'safety_alert', 'owner_change', 'decision', 'payout_change', 'agency_alert', 'agency_urgent', 'agent_stopped', 'own_cam_start', 'creator_morning'));--> statement-breakpoint
CREATE POLICY "own_rows" ON "notification_choices" AS PERMISSIVE FOR ALL TO public USING ("notification_choices"."user_id" = nullif(current_setting('app.user_id', true), '')) WITH CHECK ("notification_choices"."user_id" = nullif(current_setting('app.user_id', true), ''));--> statement-breakpoint
ALTER TABLE "notification_choices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "notification_choices" FROM nirvana_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "notification_choices" TO nirvana_app;
