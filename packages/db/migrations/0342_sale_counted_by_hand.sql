-- ADR 0101 §§ 24, 25, 30: the validator may count a sale the rules leave to nobody (a Mass DM, a sale given to the
-- agent) or hold as contested; the check still named the first two reasons only. Wider: every row kept passes.
ALTER TABLE "pay_sale_decisions" DROP CONSTRAINT "pay_sale_decisions_count_check";--> statement-breakpoint
ALTER TABLE "pay_sale_decisions" ADD CONSTRAINT "pay_sale_decisions_count_check" CHECK ("pay_sale_decisions"."outcome" <> 'count' or ("pay_sale_decisions"."author_member_id" is not null and "pay_sale_decisions"."link_version" is not null and ("pay_sale_decisions"."reason" is null or "pay_sale_decisions"."reason" in ('off_shift', 'status_unknown', 'late_unlock_contested'))));
