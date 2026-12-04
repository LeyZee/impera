import {
  BonusSchema,
  BonusTierSchema,
  calendarDayAt,
  CarryOverSchema,
  CollectiveReachedSchema,
  CommissionStatementIdSchema,
  CommissionStatementRulesSchema,
  CommissionStatementStatusSchema,
  CurrencySchema,
  EarningsBaseSchema,
  ExchangeRateSchema,
  LateReportSchema,
  PayAdjustmentSchema,
  PayEngineVersionSchema,
  PayPeriodClosingSchema,
  payPeriodAt,
  PayPeriodSchema,
  PayPeriodWindowSchema,
  PenaltySchema,
  PlatformAccountIdSchema,
  SaleEventSchema,
  ShiftReportIdSchema,
  StatementPaymentSchema,
  TeamMemberIdSchema,
  PAYROLL_ENTRIES_MAX,
  PayrollEntriesSchema,
  penaltyCovers,
  UserIdSchema,
  type EarningsBase,
  type InvoiceNotIssuedReason,
  type PayoutBlock,
  type PayPeriod,
  type PayrollSettings,
  type StatementCountedSales,
  type TeamScope,
} from '@impera/contracts';
import { and, eq, inArray, payInReach, schema, sql, withAdmin, withMember, type Database } from '@impera/db';
import { z } from 'zod';

import { PayrollForbidden } from '../../contractors/pure';
import { redactAuthors } from '../domain/authors';
import { PayPeriodCursorInvalid, PayrollEntriesTooMany } from '../domain/errors';
import { blockFor } from '../domain/period-blocks';
import { lateNetOf } from '../domain/period-figures';
import type { PayoutVerdict, PayrollReadStore, StoredStatement } from '../domain/ports';

import { blockOfRow } from './period-blocks';
import type { PayoutGate } from './ports';
import {
  adjustmentOfRow,
  bonusOfRow,
  bonusTierSetOfRow,
  collectiveGoalOfRow,
  exchangeRateOfRow,
  penaltiesSpanning,
  penaltyOfRow,
  settingsFor,
  type PayInputReads,
} from './snapshot';
import { managerReach } from './statement-reach';

const {
  bonuses,
  bonusTierSets,
  collectiveGoals,
  commissionStatementLines,
  commissionStatements,
  exchangeRates,
  payAdjustments,
  payPeriodBlocks,
  payPeriodClosings,
  payPeriods,
  penalties,
  teamMembers,
} = schema;

const iso = (at: Date | null): string | null => (at === null ? null : at.toISOString());

export const CountedSchema = z.object({
  bonuses: z.array(BonusSchema),
  penalties: z.array(PenaltySchema),
  carryOversIn: z.array(CarryOverSchema),
  adjustments: z.array(PayAdjustmentSchema),
});

/** A `bigint` as pg gives it, in text, read only within JavaScript's exact integers: never rounded. */
const ExactIntegerSchema = z
  .string()
  .regex(/^-?\d+$/u)
  .transform((text) => BigInt(text))
  .refine((value) => value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER))
  .transform(Number);

/** One period of the list, its counts and sums as the database gives them back. */
const PeriodTotalsSchema = z.object({
  draft: ExactIntegerSchema,
  validated: ExactIntegerSchema,
  paid: ExactIntegerSchema,
  carried: ExactIntegerSchema,
  net: ExactIntegerSchema,
  payable: ExactIntegerSchema,
  validatedPayable: ExactIntegerSchema,
  carriedAmount: ExactIntegerSchema,
  sent: ExactIntegerSchema,
});

/** A page of periods ends on a period, which the next page starts after (api.md § Pagination). */
const encodePeriodCursor = (period: PayPeriod): string => Buffer.from(period).toString('base64url');

function decodePeriodCursor(cursor: string | undefined): PayPeriod | null {
  if (cursor === undefined) return null;
  const parsed = PayPeriodSchema.safeParse(Buffer.from(cursor, 'base64url').toString());
  if (!parsed.success) throw new PayPeriodCursorInvalid();
  return parsed.data;
}

/** A sale a line on the platform's net counted, as the job stored it (CRM-03): what a reader is told of it. */
const StoredLineSaleSchema = z.object({
  event: SaleEventSchema,
  netMinor: z.number().int(),
  lateFrom: PayPeriodSchema.nullish(),
});

/**
 * What a line counted, from the sales it stored: how many sales and refunds, how many came after the closing of their
 * own period and their net; never an identifier. `null` on a line of reports.
 */
function countedSalesOf(base: EarningsBase, sales: unknown): StatementCountedSales | null {
  if (base === 'gross_chain') return null;
  const lines = z.array(StoredLineSaleSchema).parse(sales);
  const late = lines.filter((one) => one.lateFrom != null);
  return {
    sales: lines.filter((one) => one.event === 'sale').length,
    refunds: lines.filter((one) => one.event === 'refund').length,
    late: late.length,
    lateNetMinor: late.reduce((total, one) => total + one.netMinor, 0),
  };
}

/**
 * Pay as its reader may see it (EQ-04), through `withMember`: the policies decide which statements come back (one's
 * own for a member, all of them for the owner and an active manager), never the code.
 */
/**
 * The settings as the reader may see them (avis Sécurité, 03/12): the owner's threshold of the sales to decide is the
 * agency's figure, read by the owner and an active manager only; a member reading for himself gets `null`.
 */
const settingsSeenBy = (scope: TeamScope, settings: PayrollSettings): PayrollSettings =>
  scope === 'self' ? { ...settings, saleOwnerAboveMinor: null } : settings;

export function createDrizzlePayrollReadStore(
  db: Database,
  adminDb: Database,
  reads: Pick<PayInputReads, 'agencyTimeZone'>,
  now: () => Date,
  gate: PayoutGate,
): PayrollReadStore {
  return {
    // Every statement of the period at its current revision, read as the admin role: only two sums come out.
    teamTotalsUnscoped: (period: PayPeriod) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({
            statementId: commissionStatements.id,
            netMinor: commissionStatements.netMinor,
          })
          .from(commissionStatements)
          .where(eq(commissionStatements.period, period));
        const lines =
          rows.length === 0
            ? []
            : await tx
                .select({
                  grossMinor: commissionStatementLines.grossMinor,
                  netMinor: commissionStatementLines.netMinor,
                  lateReports: commissionStatementLines.lateReports,
                  base: commissionStatementLines.base,
                  sales: commissionStatementLines.sales,
                })
                .from(commissionStatementLines)
                .innerJoin(
                  commissionStatements,
                  and(
                    eq(commissionStatements.id, commissionStatementLines.statementId),
                    eq(commissionStatements.revision, commissionStatementLines.revision),
                  ),
                )
                .where(eq(commissionStatements.period, period));
        return {
          netMinor: rows.reduce((total, row) => total + row.netMinor, 0),
          lateNetMinor: lateNetOf([
            {
              lines: lines.map((line) => ({
                grossMinor: line.grossMinor,
                netMinor: line.netMinor,
                lateReports: z.array(LateReportSchema).parse(line.lateReports),
                countedSales: countedSalesOf(EarningsBaseSchema.parse(line.base), line.sales),
              })),
            },
          ]),
        };
      }),
    period: (userId, period: PayPeriod) =>
      withMember(db, userId, async (tx, scope) => {
        const [own] = await tx
          .select({ id: teamMembers.id })
          .from(teamMembers)
          .where(eq(teamMembers.userId, userId));
        const [windowRow] = await tx.select().from(payPeriods).where(eq(payPeriods.period, period));
        const window =
          windowRow === undefined
            ? null
            : PayPeriodWindowSchema.parse({
                period: windowRow.period,
                startsAt: windowRow.startsAt.toISOString(),
                endsAt: windowRow.endsAt.toISOString(),
                timeZone: windowRow.timeZone,
              });
        const [closingRow] = await tx
          .select()
          .from(payPeriodClosings)
          .where(eq(payPeriodClosings.period, period));
        const [first] = await tx
          .select({ period: sql`min(${payPeriodClosings.period})::text` })
          .from(payPeriodClosings);
        const [blockRow] = await tx.select().from(payPeriodBlocks).where(eq(payPeriodBlocks.period, period));
        // An active manager reads the statements of the creators of his own list, and his own (`managerReach`).
        const reach = scope === 'agency' ? await managerReach(tx, userId, own?.id ?? null) : undefined;
        const statementRows = await tx
          .select()
          .from(commissionStatements)
          .where(and(eq(commissionStatements.period, period), reach))
          .orderBy(commissionStatements.memberId);
        const lineRows =
          statementRows.length === 0
            ? []
            : await tx
                .select()
                .from(commissionStatementLines)
                .innerJoin(
                  commissionStatements,
                  and(
                    eq(commissionStatements.id, commissionStatementLines.statementId),
                    eq(commissionStatements.revision, commissionStatementLines.revision),
                  ),
                )
                .where(
                  inArray(
                    commissionStatementLines.statementId,
                    statementRows.map((row) => row.id),
                  ),
                )
                .orderBy(
                  commissionStatementLines.platformAccountId,
                  commissionStatementLines.currency,
                  commissionStatementLines.vatBps,
                  commissionStatementLines.platformFeeBps,
                  // An account's two bases in one period stay two lines, its reports' first (CRM-03).
                  commissionStatementLines.base,
                );
        const tierRows = await tx
          .select()
          .from(bonusTierSets)
          .where(sql`${bonusTierSets.fromPeriod} <= ${period}`);
        const goalRows = await tx.select().from(collectiveGoals).where(eq(collectiveGoals.period, period));
        const settings = settingsSeenBy(scope, await settingsFor(tx, period));
        // What would stop a transfer recorded today (ADR 0041 § 4): shown before the owner makes it.
        const toPay = statementRows.filter((row) => row.status === 'validated' && row.payableMinor > 0);
        // Today in the agency's zone, read once: the transfer's day here, and the day a late payout counts to.
        const agencyTimeZone = await reads.agencyTimeZone(tx);
        const today = calendarDayAt(now(), agencyTimeZone);
        const payouts =
          toPay.length === 0
            ? new Map<string, PayoutVerdict>()
            : await gate.verdicts(
                tx,
                toPay.map((row) => ({ memberId: row.memberId, statementId: row.id })),
                today,
              );
        const payoutBlockOf = (row: (typeof statementRows)[number]): PayoutBlock | null => {
          const payout = payouts.get(row.id);
          if (payout === undefined || !toPay.includes(row)) return null;
          return payout.kind === 'blocked' ? { reason: payout.reason, year: payout.year } : null;
        };
        // Why their documents are not issued (recette EQP-04): what is left to do, said on the statement. Only the
        // statements read above, under the reader's policies; only a reason comes out.
        const unissued = toPay.filter((row) => payoutBlockOf(row)?.reason === 'documents_not_issued');
        const notIssued =
          unissued.length === 0
            ? new Map<string, InvoiceNotIssuedReason>()
            : await withAdmin(adminDb, (admin) =>
                gate.notIssuedReasonsUnscoped(
                  admin,
                  unissued.map((row) => ({ memberId: row.memberId, statementId: row.id })),
                  today,
                ),
              );

        const statements: StoredStatement[] = statementRows.map((row) => {
          if (window === null) throw new Error(`Statement ${row.id} without its period`);
          const counted = CountedSchema.parse(row.counted);
          const teamShare =
            row.teamShareBps === null || row.teamShareMinor === null || row.teamShareBaseMinor === null
              ? null
              : {
                  baseNetMinor: row.teamShareBaseMinor,
                  bps: row.teamShareBps,
                  amountMinor: row.teamShareMinor,
                };
          return {
            statement: {
              id: CommissionStatementIdSchema.parse(row.id),
              memberId: TeamMemberIdSchema.parse(row.memberId),
              window,
              status: CommissionStatementStatusSchema.parse(row.status),
              revision: row.revision,
              engineVersion: PayEngineVersionSchema.parse(row.engineVersion),
              inputsHash: row.inputsHash,
              lines: lineRows
                .filter(({ commission_statement_lines: line }) => line.statementId === row.id)
                .map(({ commission_statement_lines: line }) => {
                  const base = EarningsBaseSchema.parse(line.base);
                  return {
                    platformAccountId: PlatformAccountIdSchema.parse(line.platformAccountId),
                    currency: CurrencySchema.parse(line.currency),
                    vatBps: line.vatBps,
                    platformFeeBps: line.platformFeeBps,
                    rateMicros: line.rateMicros,
                    grossMinor: line.grossMinor,
                    grossEurMinor: line.grossEurMinor,
                    exclVatMinor: line.exclVatMinor,
                    netMinor: line.netMinor,
                    commissionMinor: line.commissionMinor,
                    shiftReportIds: z.array(ShiftReportIdSchema).parse(line.shiftReportIds),
                    lateReports: z.array(LateReportSchema).parse(line.lateReports),
                    base,
                    countedSales: countedSalesOf(base, line.sales),
                  };
                }),
              netMinor: row.netMinor,
              commissionMinor: row.commissionMinor,
              teamShare,
              tierBonus: BonusTierSchema.nullable().parse(row.tierBonus),
              collectiveBonusMinor: row.collectiveBonusMinor,
              bonuses: counted.bonuses,
              penalties: counted.penalties,
              carryOversIn: counted.carryOversIn,
              adjustments: counted.adjustments,
              bonusesMinor: row.bonusesMinor,
              penaltiesRequestedMinor: row.penaltiesRequestedMinor,
              penaltiesMinor: row.penaltiesMinor,
              carryOversInMinor: row.carryOversInMinor,
              adjustmentsMinor: row.adjustmentsMinor,
              totalMinor: row.totalMinor,
              carryOverOutMinor: row.carryOverOutMinor,
              writtenOffMinor: row.writtenOffMinor,
              payableMinor: row.payableMinor,
              rules: CommissionStatementRulesSchema.parse(row.rules),
              computedAt: row.computedAt.toISOString(),
              validatedAt: iso(row.validatedAt),
              validatedBy: row.validatedBy === null ? null : UserIdSchema.parse(row.validatedBy),
              paidAt: iso(row.paidAt),
              paidBy: row.paidBy === null ? null : UserIdSchema.parse(row.paidBy),
              payment:
                row.paidOn === null
                  ? null
                  : StatementPaymentSchema.parse({
                      paidOn: row.paidOn,
                      method: row.paymentMethod,
                      reference: row.paymentReference,
                      sentMinor: row.sentMinor,
                    }),
              payoutBlock: payoutBlockOf(row),
              notIssuedReason: notIssued.get(row.id) ?? null,
            },
            team: {
              netMinor: row.teamNetMinor,
              collective: CollectiveReachedSchema.nullable().parse(row.collective),
            },
          };
        });

        return {
          reader: { scope, memberId: own === undefined ? null : TeamMemberIdSchema.parse(own.id) },
          window,
          firstClosed: PayPeriodSchema.nullable().parse(first?.period ?? null),
          closing:
            closingRow === undefined
              ? null
              : PayPeriodClosingSchema.parse({
                  period: closingRow.period,
                  exchangeRates: z.array(ExchangeRateSchema).parse(closingRow.exchangeRates),
                  closedBy: closingRow.closedBy,
                  closedAt: closingRow.closedAt.toISOString(),
                }),
          blocked: blockRow === undefined ? null : blockOfRow(blockRow),
          agency: { timeZone: agencyTimeZone, today },
          statements,
          bonusTierSets: tierRows.map(bonusTierSetOfRow),
          collectiveGoals: goalRows.map(collectiveGoalOfRow),
          settings,
        };
      }),

    // The periods, counts and sums of the statements the policies give back, in one statement: the team's for the
    // owner and an active manager, a member's own for a member. A member reads of a closing only its date. A blocked
    // period comes too without any statement (recette du 28/10, Équipe G1), its counts and sums at zero.
    periods: (userId, page) =>
      withMember(db, userId, async (tx, scope) => {
        const validatedOrPaid = sql`${commissionStatements.status} in ('validated', 'paid')`;
        const before = decodePeriodCursor(page.cursor);
        const [own] = await tx
          .select({ id: teamMembers.id })
          .from(teamMembers)
          .where(eq(teamMembers.userId, userId));
        const reader = { scope, memberId: own === undefined ? null : TeamMemberIdSchema.parse(own.id) };
        // The counts and sums of an active manager are those of the statements he reaches (`managerReach`).
        const reach = scope === 'agency' ? await managerReach(tx, userId, own?.id ?? null) : undefined;
        const rows = await tx
          .select({
            period: payPeriods.period,
            startsAt: payPeriods.startsAt,
            endsAt: payPeriods.endsAt,
            timeZone: payPeriods.timeZone,
            closedAt: payPeriodClosings.closedAt,
            closedBy: payPeriodClosings.closedBy,
            block: payPeriodBlocks,
            totals: {
              draft: sql`count(*) filter (where ${commissionStatements.status} = 'draft')::text`,
              validated: sql`count(*) filter (where ${commissionStatements.status} = 'validated')::text`,
              paid: sql`count(*) filter (where ${commissionStatements.status} = 'paid')::text`,
              // Under the minimum the carry-over is positive, below zero it is negative: both are carried, once a
              // validation carried them; a statement still to validate owes and carries nothing yet.
              carried: sql`count(*) filter (where ${commissionStatements.carryOverOutMinor} <> 0 and ${validatedOrPaid})::text`,
              net: sql`coalesce(sum(${commissionStatements.netMinor}), 0)::text`,
              payable: sql`coalesce(sum(${commissionStatements.payableMinor}), 0)::text`,
              validatedPayable: sql`coalesce(sum(${commissionStatements.payableMinor}) filter (where ${validatedOrPaid}), 0)::text`,
              carriedAmount: sql`coalesce(sum(${commissionStatements.carryOverOutMinor}) filter (where ${validatedOrPaid}), 0)::text`,
              sent: sql`coalesce(sum(${commissionStatements.sentMinor}), 0)::text`,
            },
          })
          .from(payPeriods)
          .leftJoin(commissionStatements, and(eq(commissionStatements.period, payPeriods.period), reach))
          .leftJoin(payPeriodClosings, eq(payPeriodClosings.period, payPeriods.period))
          .leftJoin(payPeriodBlocks, eq(payPeriodBlocks.period, payPeriods.period))
          .where(before === null ? undefined : sql`${payPeriods.period} < ${before}`)
          .groupBy(payPeriods.period, payPeriodClosings.period, payPeriodBlocks.period)
          // A period with a statement the reader reads, or blocked: for the agency always, for a member when their
          // own report blocks it (a member without a rate has no statement there, and must still see why).
          .having(
            sql`count(${commissionStatements.id}) > 0 or (${payPeriodBlocks.period} is not null and (${scope} <> 'self' or ${reader.memberId}::uuid = any(${payPeriodBlocks.memberIds})))`,
          )
          .orderBy(sql`${payPeriods.period} desc`)
          .limit(page.limit + 1);
        const items = rows.slice(0, page.limit).map((row) => {
          const totals = PeriodTotalsSchema.parse(row.totals);
          return {
            window: PayPeriodWindowSchema.parse({
              period: row.period,
              startsAt: row.startsAt.toISOString(),
              endsAt: row.endsAt.toISOString(),
              timeZone: row.timeZone,
            }),
            closedAt: iso(row.closedAt),
            closedBy: scope === 'self' || row.closedBy === null ? null : UserIdSchema.parse(row.closedBy),
            blocked: blockFor(row.block === null ? null : blockOfRow(row.block), reader),
            statements: {
              draft: totals.draft,
              validated: totals.validated,
              paid: totals.paid,
              carried: totals.carried,
            },
            netMinor: totals.net,
            payableMinor: totals.payable,
            validatedPayableMinor: totals.validatedPayable,
            carriedMinor: totals.carriedAmount,
            paidMinor: totals.sent,
          };
        });
        const last = items.at(-1);
        return {
          items,
          nextCursor:
            rows.length > page.limit && last !== undefined ? encodePeriodCursor(last.window.period) : null,
        };
      }),

    settings: (userId) =>
      withMember(db, userId, async (tx, scope) =>
        settingsSeenBy(scope, await settingsFor(tx, payPeriodAt(now(), await reads.agencyTimeZone(tx)))),
      ),

    // The period's entries as the policies give them back, cancelled ones included: the team's for the owner and an
    // active manager, one's own for anyone else, who reads no author (`redactAuthors`). Each list is read one past its
    // cap, so that a longer one is refused, never cut short.
    entries: (userId, period) =>
      withMember(db, userId, async (tx, scope) => {
        const read = PAYROLL_ENTRIES_MAX + 1;
        const bonusRows = await tx
          .select()
          .from(bonuses)
          .where(eq(bonuses.period, period))
          .orderBy(sql`${bonuses.createdAt} desc, ${bonuses.id} desc`)
          .limit(read);
        const penaltyRows = await tx
          .select()
          .from(penalties)
          .where(penaltiesSpanning(period))
          .orderBy(sql`${penalties.createdAt} desc, ${penalties.id} desc`)
          .limit(read);
        const adjustmentRows = await tx
          .select()
          .from(payAdjustments)
          .where(eq(payAdjustments.period, period))
          .orderBy(sql`${payAdjustments.createdAt} desc, ${payAdjustments.id} desc`)
          .limit(read);
        if ([bonusRows, penaltyRows, adjustmentRows].some((rows) => rows.length > PAYROLL_ENTRIES_MAX))
          throw new PayrollEntriesTooMany(PAYROLL_ENTRIES_MAX);
        // An active manager reads those of the members within his reach only (avenant du 04/12/2026 à l'ADR 0023), and
        // never another manager's: those are the owner's alone (`payInReach`).
        const reach = scope === 'agency' ? await payInReach(tx, userId) : null;
        const reached = (entry: { readonly memberId: string }): boolean =>
          reach === null || reach.has(entry.memberId);

        return PayrollEntriesSchema.parse({
          period,
          ...redactAuthors(scope, {
            bonuses: bonusRows.map(bonusOfRow).filter(reached),
            penalties: penaltyRows
              .map(penaltyOfRow)
              .filter((penalty) => penaltyCovers(penalty, period))
              .filter(reached),
            adjustments: adjustmentRows.map(adjustmentOfRow).filter(reached),
          }),
        });
      }),

    // The agency's, closed by default: the owner and an active manager read it, anyone else is refused (a member, an
    // inactive manager, an account outside the team), who reads the rate their own lines were computed on.
    exchangeRates: (userId) =>
      withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new PayrollForbidden();
        const [usd] = await tx
          .select()
          .from(exchangeRates)
          .where(eq(exchangeRates.currency, 'USD'))
          .orderBy(sql`${exchangeRates.day} desc`)
          .limit(1);
        return { usd: usd === undefined ? null : exchangeRateOfRow(usd) };
      }),
  };
}
