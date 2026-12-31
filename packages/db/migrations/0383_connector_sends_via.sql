-- ADR 0213. Additive. `connector_sends.via`: which way each send left. `sending_keys`: the second key of a platform, the
-- only one that writes to fans, sealed under its own label. Closed to the application role: row security forced without
-- any policy, every right revoked; the service role alone reads and writes it. The rights of each key as last read, and
-- until when an account is known to be written with the key. `messages.withdrawal`: a message of hers taken back from the
-- platform, by whom and when; its words stay.
CREATE TABLE "sending_keys" (
	"platform" text PRIMARY KEY NOT NULL,
	"key_ciphertext" "bytea" NOT NULL,
	"key_version" text NOT NULL,
	"rights" jsonb,
	"rights_read_at" timestamp with time zone,
	"saved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sending_keys_platform_check" CHECK ("sending_keys"."platform" in ('reveal', 'onlyfans', 'instagram', 'impera'))
);
--> statement-breakpoint
ALTER TABLE "conversation_events" DROP CONSTRAINT "conversation_events_type_check";--> statement-breakpoint
ALTER TABLE "domain_events" DROP CONSTRAINT "domain_events_type_check";--> statement-breakpoint
ALTER TABLE "connector_sends" DROP CONSTRAINT "connector_sends_state_check";--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "withdrawal" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "withdrawn_by" text;--> statement-breakpoint
ALTER TABLE "sales_feed_credentials" ADD COLUMN "rights" jsonb;--> statement-breakpoint
ALTER TABLE "sales_feed_credentials" ADD COLUMN "rights_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connector_sends" ADD COLUMN "via" text DEFAULT 'session' NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_accounts" ADD COLUMN "key_sends_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_withdrawn_by_user_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_events" ADD CONSTRAINT "conversation_events_type_check" CHECK ("conversation_events"."type" in ('message_received', 'message_sent', 'send_attempted', 'send_failed', 'send_verified', 'send_settled', 'message_withdrawn', 'media_described', 'draft_created', 'draft_approved', 'draft_edited', 'draft_rejected', 'draft_expired', 'fact_proposed', 'fact_confirmed', 'fact_rejected', 'summary_refreshed', 'handoff_requested', 'alert_triggered', 'custom_order_opened', 'objection_reply_used', 'reply_skipped', 'reply_deferred', 'fan_signs_seen', 'fan_time_waster_changed', 'desire_scored', 'fan_availability_changed', 'care_opened', 'care_closed', 'takeover_started', 'takeover_ended', 'mode_changed', 'kill_switch_toggled', 'follow_up_scheduled', 'follow_up_cancelled', 'offer_made', 'sale_detected', 'script_started', 'script_step_sent', 'script_step_opened', 'script_step_refused', 'script_ended', 'script_branch_taken', 'scripts_exhausted', 'sale_trouble', 'script_abandon_teased', 'meeting_answered', 'offer_proposed', 'session_state_changed', 'budget_threshold_crossed', 'ai_credits_low', 'ai_quota_exhausted', 'backup_overdue', 'exchange_rate_overdue', 'invoice_not_issued', 'invoice_pdf_conflict', 'invoice_pdf_missing', 'invoice_contested', 'invoice_due_soon', 'invoice_overdue', 'contractor_document_expiring', 'automatic_closed', 'fan_flag_set', 'fan_flag_cleared', 'fan_fragile_dismissed', 'sales_feed_signal', 'sales_feed_mismatch', 'agency_share_mismatch', 'agency_share_changed', 'account_uncovered', 'shift_not_taken', 'departure_reveal_open', 'custom_order_deposit_recognized', 'custom_order_deposit_refunded', 'custom_order_unanswered', 'custom_order_held', 'custom_order_late', 'connection_state_changed', 'security_alert', 'content_drop_received', 'content_media_expiring', 'content_media_erased', 'content_media_erase_failed', 'error'));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_withdrawal_check" CHECK ("messages"."withdrawal" in ('asked', 'withdrawn'));--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_withdrawal_whole_check" CHECK (("messages"."withdrawal" is null) = ("messages"."withdrawn_at" is null) and ("messages"."withdrawal" is null) = ("messages"."withdrawn_by" is null) and ("messages"."withdrawal" is null or "messages"."direction" = 'outbound'));--> statement-breakpoint
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_type_check" CHECK ("domain_events"."type" in ('message_received', 'message_sent', 'send_attempted', 'send_failed', 'send_verified', 'send_settled', 'message_withdrawn', 'media_described', 'draft_created', 'draft_approved', 'draft_edited', 'draft_rejected', 'draft_expired', 'fact_proposed', 'fact_confirmed', 'fact_rejected', 'summary_refreshed', 'handoff_requested', 'alert_triggered', 'custom_order_opened', 'objection_reply_used', 'reply_skipped', 'reply_deferred', 'fan_signs_seen', 'fan_time_waster_changed', 'desire_scored', 'fan_availability_changed', 'care_opened', 'care_closed', 'takeover_started', 'takeover_ended', 'mode_changed', 'kill_switch_toggled', 'follow_up_scheduled', 'follow_up_cancelled', 'offer_made', 'sale_detected', 'script_started', 'script_step_sent', 'script_step_opened', 'script_step_refused', 'script_ended', 'script_branch_taken', 'scripts_exhausted', 'sale_trouble', 'script_abandon_teased', 'meeting_answered', 'offer_proposed', 'session_state_changed', 'budget_threshold_crossed', 'ai_credits_low', 'ai_quota_exhausted', 'backup_overdue', 'exchange_rate_overdue', 'invoice_not_issued', 'invoice_pdf_conflict', 'invoice_pdf_missing', 'invoice_contested', 'invoice_due_soon', 'invoice_overdue', 'contractor_document_expiring', 'automatic_closed', 'fan_flag_set', 'fan_flag_cleared', 'fan_fragile_dismissed', 'sales_feed_signal', 'sales_feed_mismatch', 'agency_share_mismatch', 'agency_share_changed', 'account_uncovered', 'shift_not_taken', 'departure_reveal_open', 'custom_order_deposit_recognized', 'custom_order_deposit_refunded', 'custom_order_unanswered', 'custom_order_held', 'custom_order_late', 'connection_state_changed', 'security_alert', 'content_drop_received', 'content_media_expiring', 'content_media_erased', 'content_media_erase_failed', 'error'));--> statement-breakpoint
ALTER TABLE "connector_sends" ADD CONSTRAINT "connector_sends_via_check" CHECK ("connector_sends"."via" in ('session', 'key'));--> statement-breakpoint
ALTER TABLE "connector_sends" ADD CONSTRAINT "connector_sends_state_check" CHECK ("connector_sends"."state" in ('pending', 'sent', 'refused'));--> statement-breakpoint
ALTER TABLE "sending_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sending_keys" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- From nothing, whatever the default privileges gave.
REVOKE ALL ON "sending_keys" FROM nirvana_app;--> statement-breakpoint
REVOKE ALL ON "sending_keys" FROM impera_service;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sending_keys" TO impera_service;--> statement-breakpoint
GRANT UPDATE ("key_sends_until") ON "platform_accounts" TO impera_service;
