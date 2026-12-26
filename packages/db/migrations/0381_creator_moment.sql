-- « Ton moment », « Tout de suite » and how long before her appointment her phone rings (ADR 0042 § 7, amended): the
-- reasons a creator is told under, and her own reminder.
ALTER TABLE "notification_deliveries" DROP CONSTRAINT "notification_deliveries_reason_check";--> statement-breakpoint
ALTER TABLE "notification_choices" ADD COLUMN "cam_reminder_minutes" integer;--> statement-breakpoint
ALTER TABLE "notification_choices" ADD CONSTRAINT "notification_choices_cam_reminder_check" CHECK ("notification_choices"."cam_reminder_minutes" between 1 and 10080);--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_reason_check" CHECK ("notification_deliveries"."reason" in ('sale', 'own_shift_start', 'own_shift_end', 'reminder', 'routine', 'streak', 'team', 'agency_share', 'creator_alert', 'safety_alert', 'owner_change', 'decision', 'payout_change', 'agency_alert', 'agency_urgent', 'agent_stopped', 'own_cam_start', 'creator_morning', 'creator_moment', 'creator_now', 'creator_tonight', 'own_cam_change'));
