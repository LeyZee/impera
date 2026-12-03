import { AuditEntryIdSchema, newId } from '@impera/contracts';
import { schema, type Transaction } from '@impera/db';

import type { Actor } from '../../contractors/pure';

/**
 * What pay writes in the audit log: an action on a statement, a period, a member's entry, a team rule, a sale.
 */
type AuditedAction =
  | 'commission_statement.validate'
  | 'commission_statement.pay'
  | 'pay_period.close'
  | 'bonus.create'
  | 'bonus.cancel'
  | 'penalty.create'
  | 'penalty.cancel'
  | 'pay_adjustment.create'
  | 'bonus_tier_set.create'
  | 'collective_goal.create'
  | 'payout_minimum.create'
  | 'payroll_settings.update'
  | 'payroll_settings.late_unlock'
  | 'pay_sale_decision.create'
  | 'pay_sale_signal.create'
  | 'sale_claim.create'
  | 'sale_claim.answer';

/** Who did what (append-only, `audit_log`): never a name. */
export async function audit(
  tx: Transaction,
  actor: Actor,
  action: AuditedAction,
  entity: {
    readonly kind:
      | 'commission_statement'
      | 'pay_period'
      | 'bonus'
      | 'penalty'
      | 'pay_adjustment'
      | 'bonus_tier_set'
      | 'collective_goal'
      | 'payout_minimum'
      | 'payroll_settings'
      | 'pay_sale_decision'
      | 'pay_sale_signal'
      | 'sale_claim';
    readonly id: string;
  },
  details: Record<string, unknown>,
): Promise<void> {
  await tx.insert(schema.auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: actor.userId,
    action,
    entity: entity.kind,
    entityId: entity.id,
    details,
    ip: actor.ip,
  });
}
