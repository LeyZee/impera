import {
  WeekCommissionsSchema,
  type CommissionStatementStatus,
  type EarningsBase,
  type PayPeriod,
  type TeamMemberId,
  type WeekCommissions,
} from '@impera/contracts';

/** One line of a statement as pay wrote it: its euro net and commission, and its sales with their instants. */
export interface WeekCommissionLine {
  readonly memberId: TeamMemberId;
  readonly period: PayPeriod;
  /** The period's last day, both included: a line of reports is shared out by days. */
  readonly lastDay: string;
  readonly status: CommissionStatementStatus;
  readonly base: EarningsBase;
  readonly netMinor: number;
  readonly commissionMinor: number;
  /** In the line's currency; empty on a line of reports. */
  readonly sales: readonly { readonly netMinor: number; readonly occurredAt: Date | null }[];
}

/** The week read: its days in the agency's zone, and its instants (Monday 0 h to the next Monday 0 h). */
interface Week {
  readonly monday: string;
  readonly from: Date;
  readonly to: Date;
}

const DAY_MS = 86_400_000;
const sundayOf = (monday: string): string =>
  new Date(Date.parse(`${monday}T00:00:00Z`) + 6 * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (first: string, last: string): number =>
  Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY_MS) + 1;

/** The share of a line that falls in the week, as a fraction `[part, whole]`; `null` when nothing of it does. */
function shareOf(line: WeekCommissionLine, week: Week): readonly [number, number] | null {
  if (line.base === 'gross_chain') {
    const first = line.period > week.monday ? line.period : week.monday;
    const sunday = sundayOf(week.monday);
    const last = line.lastDay < sunday ? line.lastDay : sunday;
    if (last < first) return null;
    return [daysBetween(first, last), daysBetween(line.period, line.lastDay)];
  }
  const whole = line.sales.reduce((sum, sale) => sum + sale.netMinor, 0);
  const part = line.sales
    .filter((sale) => sale.occurredAt !== null && sale.occurredAt >= week.from && sale.occurredAt < week.to)
    .reduce((sum, sale) => sum + sale.netMinor, 0);
  return whole === 0 || part === 0 ? null : [part, whole];
}

const shared = (amount: number, [part, whole]: readonly [number, number]): number =>
  Math.round((amount * part) / whole);

/**
 * What each chatter cost over a week (ADR 0194 § 2, items 4 and 7): his statements' commission shared out by the net
 * of the week's sales, or by its days for a line of reports. An estimate, never what pay pays: bonuses, penalties,
 * a manager's team share and carry-overs are left out, and a draft may still change.
 */
export function weekCommissions(lines: readonly WeekCommissionLine[], week: Week): WeekCommissions {
  const members = new Map<TeamMemberId, { netEurMinor: number; commissionMinor: number }>();
  let drafts = false;
  let undatedSales = 0;
  for (const line of lines) {
    undatedSales += line.sales.filter((sale) => sale.occurredAt === null).length;
    const share = shareOf(line, week);
    if (share === null) continue;
    if (line.status === 'draft') drafts = true;
    const member = members.get(line.memberId) ?? { netEurMinor: 0, commissionMinor: 0 };
    members.set(line.memberId, {
      netEurMinor: member.netEurMinor + shared(line.netMinor, share),
      commissionMinor: member.commissionMinor + shared(line.commissionMinor, share),
    });
  }
  return WeekCommissionsSchema.parse({
    members: [...members].map(([memberId, sums]) => ({ memberId, ...sums })),
    drafts,
    undatedSales,
  });
}
