import { agencyTransferVat, calendarDayAt, type NextPayout, type Platform } from '@impera/contracts';

import { addDays } from './daily-stats';
import type { SaleDayLine } from './sale-days';

/**
 * The agency's next transfer from a platform, estimated from its register (ADR 0204). The platform publishes no
 * transfer to its key: this is its public rule applied to the sales Impera read, never a statement. Pure.
 */

/** A platform's transfer rule, as its public guide gives it. The only place these figures are written. */
export interface PayoutRule {
  /** The days of the month transfers leave on, in order. */
  readonly daysOfMonth: readonly number[];
  /** A sale is paid at the first transfer that comes at least this many days after it. */
  readonly holdDays: number;
  /** Under it (before VAT, for the whole agency), nothing leaves: the amount waits for the next transfer. */
  readonly minimumMinor: number;
}

const PAYOUT_RULES: Readonly<Partial<Record<Platform, PayoutRule>>> = {
  reveal: { daysOfMonth: [1, 14], holdDays: 15, minimumMinor: 10_000 },
};

/** The platform's rule, `null` for one that never told us how it pays. */
export function payoutRuleOf(platform: Platform): PayoutRule | null {
  return PAYOUT_RULES[platform] ?? null;
}

/**
 * How many past transfers are replayed to know which one left last: an amount under the minimum waits, so the window
 * of the next one opens at the last that reached it.
 */
const PAST_PAYOUTS = 6;

/** The first transfer day at or after `day`. */
function payoutFrom(day: string, rule: PayoutRule): string {
  let at = day;
  while (!rule.daysOfMonth.includes(Number(at.slice(8)))) at = addDays(at, 1);
  return at;
}

/** The last transfer day before `day`. */
function payoutBefore(day: string, rule: PayoutRule): string {
  let at = addDays(day, -1);
  while (!rule.daysOfMonth.includes(Number(at.slice(8)))) at = addDays(at, -1);
  return at;
}

/** The past transfers replayed, oldest first, then the next one. */
function payoutDays(today: string, rule: PayoutRule): { readonly past: readonly string[]; next: string } {
  const next = payoutFrom(today, rule);
  const past: string[] = [];
  for (let at = next; past.length < PAST_PAYOUTS;) {
    at = payoutBefore(at, rule);
    past.unshift(at);
  }
  return { past, next };
}

/** The first day of sales the estimate looks at: what the register must be read from. */
export function payoutReadsFrom(today: string, rule: PayoutRule): string {
  const [oldest = today] = payoutDays(today, rule).past;
  return addDays(oldest, 1 - rule.holdDays);
}

type Payout = NonNullable<NextPayout['payout']>;

export interface PayoutSources {
  readonly today: string;
  readonly timeZone: string;
  /** Sales and refunds since `payoutReadsFrom`: a refund whose sale is not among them is of an older sale. */
  readonly lines: readonly SaleDayLine[];
  /** The sales whose refund is being decided, read now; `null` when the platform did not say. */
  readonly askedRefunds: ReadonlySet<string> | null;
}

interface DatedSale {
  readonly id: string;
  readonly day: string;
  readonly agency: number;
  readonly refundedOn: string | null;
}

interface OldRefund {
  readonly saleDay: string | null;
  readonly on: string;
  readonly agency: number;
}

const sumOf = (rows: readonly { readonly agency: number }[]): number =>
  rows.reduce((sum, row) => sum + row.agency, 0);
const totalOf = (rows: readonly { readonly agency: number }[]) => ({
  count: rows.length,
  amountMinor: sumOf(rows),
});

/**
 * What the transfer of `on` holds when the last one to leave was that of `last`: the sales validated since, those
 * refunded meanwhile, and the refunds of sales already paid. A refund of a transfer's own day waits for the next one:
 * the hour it leaves at is not published.
 */
function contentsOf(
  sales: readonly DatedSale[],
  orphans: readonly OldRefund[],
  last: string,
  on: string,
  rule: PayoutRule,
) {
  const paidUntil = addDays(last, -rule.holdDays);
  const until = addDays(on, -rule.holdDays);
  const validated = sales.filter((sale) => sale.day > paidUntil && sale.day <= until);
  const refundedBefore = validated.filter((sale) => sale.refundedOn !== null && sale.refundedOn < on);
  const refundedAfter: OldRefund[] = [
    ...sales.flatMap((sale) =>
      sale.day <= paidUntil && sale.refundedOn !== null
        ? [{ saleDay: sale.day, on: sale.refundedOn, agency: sale.agency }]
        : [],
    ),
    ...orphans,
  ].filter((refund) => refund.on >= last && refund.on < on);
  return { validated, refundedBefore, refundedAfter, until };
}

/** The sales with their refunds, and the last transfer that left, replayed from the oldest one. */
function replay(sources: Omit<PayoutSources, 'askedRefunds'>, rule: PayoutRule) {
  const { today, timeZone } = sources;
  const dayOf = (at: Date): string => calendarDayAt(at, timeZone);
  const refunds = new Map(
    sources.lines.filter((line) => line.event === 'refund').map((line) => [line.platformSaleId, line]),
  );
  const sales: DatedSale[] = [];
  for (const line of sources.lines) {
    if (line.event !== 'sale') continue;
    const refund = refunds.get(line.platformSaleId);
    refunds.delete(line.platformSaleId);
    sales.push({
      id: line.platformSaleId,
      day: dayOf(line.occurredAt),
      agency: line.agency,
      refundedOn: refund === undefined ? null : dayOf(refund.occurredAt),
    });
  }
  const orphans = [...refunds.values()].map((line) => ({
    saleDay: null,
    on: dayOf(line.occurredAt),
    agency: line.agency,
  }));

  const { past, next } = payoutDays(today, rule);
  // The oldest one is taken as gone: what waited before it, under the minimum, left with one of the following.
  let [last = next] = past;
  let known = false;
  for (const on of past.slice(1)) {
    const at = contentsOf(sales, orphans, last, on, rule);
    const due = sumOf(at.validated) - sumOf(at.refundedBefore) - sumOf(at.refundedAfter);
    if (due < rule.minimumMinor) continue;
    last = on;
    known = true;
  }
  return { sales, orphans, last, known, next };
}

/** The first day of sale the next transfer pays: a sale before it is paid already. */
export function payoutOpensOn(sources: Omit<PayoutSources, 'askedRefunds'>, rule: PayoutRule): string {
  return addDays(replay(sources, rule).last, 1 - rule.holdDays);
}

/** The next transfer of the platform, from its register. */
export function estimateNextPayout(sources: PayoutSources, rule: PayoutRule): Payout {
  const { today, askedRefunds } = sources;
  const { sales, orphans, last, known, next } = replay(sources, rule);
  const at = contentsOf(sales, orphans, last, next, rule);
  const isAsked = (sale: DatedSale): boolean =>
    sale.refundedOn === null && askedRefunds?.has(sale.id) === true;
  const asked = at.validated.filter(isAsked);
  const amountMinor = sumOf(at.validated) - sumOf(at.refundedBefore) - sumOf(asked) - sumOf(at.refundedAfter);
  const days = at.validated.map((sale) => sale.day).toSorted();
  const [onlyRefund] = at.refundedAfter;
  const following = sales.filter((sale) => sale.day > at.until && sale.refundedOn === null && !isAsked(sale));
  return {
    on: next,
    previousOn: known ? last : null,
    minimumMinor: rule.minimumMinor,
    holdDays: rule.holdDays,
    amountMinor,
    deferred: amountMinor < rule.minimumMinor,
    vatMinor: agencyTransferVat(amountMinor),
    sales: { ...totalOf(at.validated), from: days[0] ?? null, to: days.at(-1) ?? null },
    salesUntil: at.until,
    complete: today > at.until,
    refundedBefore: totalOf(at.refundedBefore),
    refundAsked: askedRefunds === null ? null : totalOf(asked),
    refundedAfter: {
      ...totalOf(at.refundedAfter),
      saleDay: at.refundedAfter.length === 1 ? (onlyRefund?.saleDay ?? null) : null,
    },
    following: {
      on: payoutFrom(addDays(next, 1), rule),
      from: addDays(at.until, 1),
      amountMinor: sumOf(following),
    },
  };
}
