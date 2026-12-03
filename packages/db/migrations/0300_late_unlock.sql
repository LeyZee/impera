ALTER TABLE "pay_period_held_sales" DROP CONSTRAINT "pay_period_held_sales_reason_check";--> statement-breakpoint
ALTER TABLE "pay_sale_decisions" DROP CONSTRAINT "pay_sale_decisions_reason_check";--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "relaunches_message_id" uuid;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD COLUMN "late_unlock_after_send_hours" smallint;--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD COLUMN "late_unlock_decisive_hours" smallint;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_relaunches_message_id_messages_id_fk" FOREIGN KEY ("relaunches_message_id") REFERENCES "public"."messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_period_held_sales" ADD CONSTRAINT "pay_period_held_sales_reason_check" CHECK ("pay_period_held_sales"."reason" in ('chatter_unlinked', 'off_shift', 'late_unlock_contested', 'status_unknown', 'refund_before_register', 'refund_before_base'));--> statement-breakpoint
ALTER TABLE "pay_sale_decisions" ADD CONSTRAINT "pay_sale_decisions_reason_check" CHECK ("pay_sale_decisions"."reason" is null or "pay_sale_decisions"."reason" in ('chatter_unlinked', 'off_shift', 'late_unlock_contested', 'status_unknown', 'refund_before_register', 'refund_before_base'));--> statement-breakpoint
ALTER TABLE "payroll_settings" ADD CONSTRAINT "payroll_settings_late_unlock_check" CHECK (("payroll_settings"."late_unlock_after_send_hours" is null or "payroll_settings"."late_unlock_after_send_hours" between 1 and 336) and ("payroll_settings"."late_unlock_decisive_hours" is null or "payroll_settings"."late_unlock_decisive_hours" between 1 and 168));--> statement-breakpoint
GRANT UPDATE ("late_unlock_after_send_hours", "late_unlock_decisive_hours") ON "payroll_settings" TO nirvana_app;
--> statement-breakpoint
CREATE INDEX "drafts_relaunches_message_id_idx" ON "drafts" USING btree ("relaunches_message_id") WHERE "drafts"."relaunches_message_id" is not null;
