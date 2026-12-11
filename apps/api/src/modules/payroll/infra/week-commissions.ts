import {
  CommissionStatementStatusSchema,
  EarningsBaseSchema,
  PayPeriodSchema,
  payPeriodLastDay,
  payPeriodOfDay,
  SaleEventSchema,
  TeamMemberIdSchema,
  type WeekCommissions,
} from '@impera/contracts';
import { and, eq, inArray, schema, withMember, type Database } from '@impera/db';
import { z } from 'zod';

import { weekCommissions, type WeekCommissionLine } from '../domain/week-commissions';

const { commissionStatementLines, commissionStatements } = schema;

const StoredSaleSchema = z.object({
  event: SaleEventSchema,
  netMinor: z.number().int(),
  occurredAt: z.iso.datetime().nullish(),
});

/**
 * What the chatters cost over a week (ADR 0194 § 2, items 4 and 7), the owner's alone: read under his member context
 * (`withMember`), every statement of the one or two periods the week falls in, at their current revision. Anyone else,
 * a manager included, reads `null`: a member's commission is his pay (avis Sécurité, 11/12).
 */
export function createWeekCommissionsRead(
  db: Database,
): (
  userId: string,
  week: { readonly monday: string; readonly from: Date; readonly to: Date },
) => Promise<WeekCommissions | null> {
  return (userId, week) =>
    withMember(db, userId, async (tx, scope) => {
      if (scope !== 'owner') return null;
      const sunday = new Date(Date.parse(`${week.monday}T00:00:00Z`) + 6 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const periods = [...new Set([payPeriodOfDay(week.monday), payPeriodOfDay(sunday)])];
      const rows = await tx
        .select({
          memberId: commissionStatements.memberId,
          period: commissionStatements.period,
          status: commissionStatements.status,
          base: commissionStatementLines.base,
          netMinor: commissionStatementLines.netMinor,
          commissionMinor: commissionStatementLines.commissionMinor,
          sales: commissionStatementLines.sales,
        })
        .from(commissionStatements)
        .innerJoin(
          commissionStatementLines,
          and(
            eq(commissionStatementLines.statementId, commissionStatements.id),
            eq(commissionStatementLines.revision, commissionStatements.revision),
          ),
        )
        .where(inArray(commissionStatements.period, periods));
      const lines: WeekCommissionLine[] = rows.map((row) => {
        const period = PayPeriodSchema.parse(row.period);
        return {
          memberId: TeamMemberIdSchema.parse(row.memberId),
          period,
          lastDay: payPeriodLastDay(period),
          status: CommissionStatementStatusSchema.parse(row.status),
          base: EarningsBaseSchema.parse(row.base),
          netMinor: row.netMinor,
          commissionMinor: row.commissionMinor,
          sales: z
            .array(StoredSaleSchema)
            .parse(row.sales)
            .map((sale) => ({
              netMinor: sale.netMinor,
              occurredAt: sale.occurredAt == null ? null : new Date(sale.occurredAt),
            })),
        };
      });
      return weekCommissions(lines, week);
    });
}
