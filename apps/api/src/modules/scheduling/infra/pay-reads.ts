import {
  CurrencySchema,
  EarningsSourceSchema,
  PayPeriodSchema,
  PlatformAccountIdSchema,
  PlatformSchema,
  ShiftReportIdSchema,
  TeamMemberIdSchema,
  type Currency,
  type EarningsSource,
  type PayPeriod,
  type Platform,
  type PlatformAccountId,
  type ShiftReportId,
  type TeamMemberId,
} from '@impera/contracts';
import { enterCreator, schema, sql, type Transaction } from '@impera/db';
import { z } from 'zod';

import { DEFAULT_SCHEDULING_SETTINGS } from '../domain/shifts';

import { reportSource } from './rows';

/**
 * What pay reads of the planning (EQ-04, ADR 0023 § Paie), in pay's own transaction: the module owns the reports and
 * the accounts' rules, pay gets these functions through the module's `index.ts`, never the tables.
 */

/**
 * A validated report as pay counts it: its amount, and the rules of its account for the period it was made in, with
 * the VAT the platform read on that fortnight in place of the rules' own when it read one (L01-16).
 */
export interface ValidatedReportForPay {
  readonly id: ShiftReportId;
  readonly memberId: TeamMemberId;
  readonly platformAccountId: PlatformAccountId;
  /** The period it was made for, which keeps its rules wherever pay counts it. */
  readonly period: PayPeriod;
  readonly amountMinor: number;
  readonly currency: Currency;
  readonly vatBps: number;
  readonly platformFeeBps: number;
}

type SQL = ReturnType<typeof sql>;

/**
 * The VAT the platform read on an account's sales of a fortnight, in its currency (Charles, 04/12, L01-16): what it
 * took off the price the fans paid, over what was left, as `observedVatBps` says it to the owner; `vat_bps` is null when
 * it read no sale. The fortnight's days are taken in UTC: a sale at the edge only moves a sample of a rate, never a sum.
 * One query for pay, for the estimate of a report and for the member's own figures, so that they never read two VATs.
 */
export const platformVat = (account: SQL, currency: SQL, period: SQL): SQL => sql`
      select case when sum(s.gross_excl_vat_minor) > 0
                   and sum(s.gross_incl_vat_minor) >= sum(s.gross_excl_vat_minor)
                  then round((sum(s.gross_incl_vat_minor) - sum(s.gross_excl_vat_minor)) * 10000.0
                             / sum(s.gross_excl_vat_minor))::int end as vat_bps,
             count(*)::int as sales
      from platform_sales s
      where s.platform_account_id = ${account} and s.currency = ${currency} and s.event = 'sale'
        and s.occurred_at >= (${period})::date::timestamp at time zone 'UTC'
        and s.occurred_at < (case when extract(day from (${period})::date) = 1 then (${period})::date + 15
                                  else (date_trunc('month', (${period})::date) + interval '1 month')::date end)::timestamp
                            at time zone 'UTC'`;

/** What the platform read on an account's fortnight: its VAT (`null` when it read no sale) and how many sales. */
export interface PlatformVatRead {
  readonly vatBps: number | null;
  readonly sales: number;
}

const PlatformVatRowSchema = z.object({ vat_bps: z.number().int().nullable(), sales: z.number().int() });

/**
 * The VAT the platform read on `platformAccountId`'s sales of `period` in `currency`, with how many sales it rests on:
 * the estimate of a report takes it in place of the rules' own, as pay does (`validatedReports`), and the list of pay
 * rules says when it rests on fewer sales than the owner's sample (L01-16).
 */
export async function platformVatRead(
  tx: Transaction,
  platformAccountId: string,
  currency: Currency,
  period: PayPeriod,
): Promise<PlatformVatRead> {
  const result = await tx.execute(
    platformVat(sql`${platformAccountId}::uuid`, sql`${currency}`, sql`${period}`),
  );
  const row = PlatformVatRowSchema.parse(result.rows[0] ?? { vat_bps: null, sales: 0 });
  return { vatBps: row.vat_bps, sales: row.sales };
}

const RowSchema = z.object({
  id: ShiftReportIdSchema,
  member_id: TeamMemberIdSchema,
  platform_account_id: PlatformAccountIdSchema,
  period: PayPeriodSchema,
  amount_minor: z.number().int(),
  currency: CurrencySchema,
  vat_bps: z.number().int().nullable(),
  platform_fee_bps: z.number().int().nullable(),
});

/** The validated reports made for `upTo` or an earlier period that the transaction reads. */
async function validatedReports(tx: Transaction, upTo: PayPeriod): Promise<ValidatedReportForPay[]> {
  // The VAT is the one the platform read on the account's sales of the report's fortnight (`platformVat`); the rules'
  // VAT is the fallback, for a fortnight where the platform read no sale in the report's currency.
  const result = await tx.execute(sql`
    select r.id, r.member_id, r.platform_account_id, r.period::text as period, r.amount_minor, r.currency,
      coalesce(read.vat_bps, rules.vat_bps) as vat_bps, rules.platform_fee_bps
    from shift_reports r
    left join lateral (
      select a.vat_bps, a.platform_fee_bps from account_pay_rules a
      where a.platform_account_id = r.platform_account_id and a.from_period <= r.period
      order by a.from_period desc limit 1
    ) rules on true
    left join lateral (${platformVat(sql`r.platform_account_id`, sql`r.currency`, sql`r.period`)}
    ) read on true
    where r.status = 'validated' and r.period <= ${upTo}
    order by r.id`);
  return result.rows.map((raw) => {
    const row = RowSchema.parse(raw);
    if (row.vat_bps === null || row.platform_fee_bps === null) {
      throw new Error(`Validated report ${row.id} has no pay rules for its period`);
    }
    return {
      id: row.id,
      memberId: row.member_id,
      platformAccountId: row.platform_account_id,
      period: row.period,
      amountMinor: row.amount_minor,
      currency: row.currency,
      vatBps: row.vat_bps,
      platformFeeBps: row.platform_fee_bps,
    };
  });
}

/**
 * Every validated report made for `upTo` or an earlier period, on every creator: pay's job runs on the admin
 * connection, a read bounded to that job (ADR 0023 § Paie). A report was validated only under its period's rules
 * (`assertDeclarable`), so a report without them is a broken database, never a case of pay.
 */
export function validatedReportsUnscoped(tx: Transaction, upTo: PayPeriod): Promise<ValidatedReportForPay[]> {
  return validatedReports(tx, upTo);
}

/** One creator's validated reports, as the validation of a statement reads them. */
export interface CreatorReportsForPay {
  readonly creatorId: string;
  readonly reports: readonly ValidatedReportForPay[];
}

/**
 * The same reports as the member of the transaction may read them, creator by creator (`enterCreator` on the list the
 * caller checked): the validation that closes a period runs as its member, so that the policies keep the four eyes
 * (ADR 0032). The transaction is left in the last creator of the list.
 */
export async function validatedReportsScoped(
  tx: Transaction,
  creatorIds: readonly string[],
  upTo: PayPeriod,
): Promise<CreatorReportsForPay[]> {
  const read: CreatorReportsForPay[] = [];
  for (const creatorId of creatorIds) {
    await enterCreator(tx, creatorId, creatorIds);
    read.push({ creatorId, reports: await validatedReports(tx, upTo) });
  }
  return read;
}

/**
 * How many reports made for a period after `after` (any, when `null`) up to `upTo` wait for review, sent and neither
 * validated nor sent back, creator by creator as `validatedReportsScoped`: a closing would send them to the next
 * period unseen (ADR 0032). A report of a period whose pay reads the sales waits for nothing: it has no effect on pay
 * and never holds a closing (ADR 0084 § 3).
 */
export async function reportsAwaitingReviewScoped(
  tx: Transaction,
  creatorIds: readonly string[],
  after: PayPeriod | null,
  upTo: PayPeriod,
): Promise<number> {
  let waiting = 0;
  for (const creatorId of creatorIds) {
    await enterCreator(tx, creatorId, creatorIds);
    const result = await tx.execute(sql`
      select count(*)::int as count from ${schema.shiftReports}
      where ${schema.shiftReports.status} = 'submitted' and ${schema.shiftReports.period} <= ${upTo}
        and (${after}::date is null or ${schema.shiftReports.period} > ${after}::date)
        and ${reportSource} is distinct from 'detected'`);
    waiting += z.object({ count: z.number().int() }).parse(result.rows[0]).count;
  }
  return waiting;
}

/**
 * Pay's `payroll.recalculate` for a period, in the transaction that validates a report: the `payroll` module's own
 * function, which the composition root gives the planning (EQ-04), so that the job keeps one key and one number of
 * attempts.
 */
export type EnqueuePayRecalculation = (tx: Transaction, period: PayPeriod) => Promise<void>;

/** An account's rules as pay reads them for its sales (CRM-03): from which period, on which platform, which source. */
export interface AccountSourceForPay {
  readonly platformAccountId: PlatformAccountId;
  readonly platform: Platform;
  readonly fromPeriod: PayPeriod;
  readonly earningsSource: EarningsSource;
}

const SourceRowSchema = z.object({
  platform_account_id: PlatformAccountIdSchema,
  platform: PlatformSchema,
  from_period: PayPeriodSchema,
  earnings_source: EarningsSourceSchema,
});

/**
 * Every account's dated rules that the transaction reads, with its platform, oldest first: from them pay says where
 * a sale's base comes from in each period (`earningsBaseOf`, ADR 0050 § 8). In the caller's transaction and under its
 * policies: pay's job on the admin connection, a validation creator by creator.
 */
export async function accountSourcesForPay(tx: Transaction): Promise<AccountSourceForPay[]> {
  const result = await tx.execute(sql`
    select a.platform_account_id, p.platform, a.from_period::text as from_period, a.earnings_source
    from account_pay_rules a
    join platform_accounts p on p.id = a.platform_account_id
    order by a.platform_account_id, a.from_period`);
  return result.rows.map((raw) => {
    const row = SourceRowSchema.parse(raw);
    return {
      platformAccountId: row.platform_account_id,
      platform: row.platform,
      fromPeriod: row.from_period,
      earningsSource: row.earnings_source,
    };
  });
}

/**
 * A shift as pay attributes a sale to it (ADR 0050 § 5, ADR 0025): its member and account, its hours as they stand,
 * and whether it was stopped under way (no margin after its end then).
 */
export interface ShiftForPay {
  readonly memberId: TeamMemberId;
  readonly platformAccountId: PlatformAccountId;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly stopped: boolean;
}

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value));

const ShiftRowSchema = z.object({
  member_id: TeamMemberIdSchema,
  platform_account_id: PlatformAccountIdSchema,
  starts_at: instant,
  ends_at: instant,
  stopped: z.boolean(),
});

/**
 * The shifts on `platformAccountIds` that overlap `[from, to)`, cancelled ones left out, in the caller's transaction
 * and under its policies. The member's status is not read: a sale made on shift stays theirs once they are gone.
 */
export async function shiftsForPay(
  tx: Transaction,
  platformAccountIds: readonly PlatformAccountId[],
  from: Date,
  to: Date,
): Promise<ShiftForPay[]> {
  if (platformAccountIds.length === 0) return [];
  const result = await tx.execute(sql`
    select member_id, platform_account_id, starts_at, ends_at, stopped_at is not null as stopped
    from shifts
    where cancelled_at is null
      and platform_account_id in (${sql.join(
        platformAccountIds.map((one) => sql`${one}`),
        sql`, `,
      )})
      and starts_at < ${to} and ends_at > ${from}
    order by starts_at, id`);
  return result.rows.map((raw) => {
    const row = ShiftRowSchema.parse(raw);
    return {
      memberId: row.member_id,
      platformAccountId: row.platform_account_id,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      stopped: row.stopped,
    };
  });
}

/** The access margin around a shift (ADR 0025), the planning's or its default until the owner saves theirs. */
export async function accessMarginMinutesForPay(tx: Transaction): Promise<number> {
  const [row] = await tx
    .select({ minutes: schema.schedulingSettings.accessMarginMinutes })
    .from(schema.schedulingSettings);
  return row?.minutes ?? DEFAULT_SCHEDULING_SETTINGS.accessMarginMinutes;
}
