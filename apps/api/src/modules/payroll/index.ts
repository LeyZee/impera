import type { ExchangeRate, ForeignCurrency, PayPeriod, UserId, WeekCommissions } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { JobLogger } from '../contractors/pure';

import { createPayrollEntries } from './application/entries';
import { fetchExchangeRates, type RateFetchOutcome } from './application/exchange-rates';
import { createPayrollReads } from './application/periods';
import { createRecalculation, type RecalculationOutcome } from './application/recalculation';
import { createPayrollStatementReads, type PayrollStatementReads } from './application/statement-reads';
import { createPayrollValidation } from './application/validation';
import type { RateJobSince } from './domain/ports';
import { createEcbSource, type GetLike } from './infra/ecb';
import { createDrizzlePayrollEntryStore, writeContestCorrection } from './infra/entry-store';
import { createDrizzlePayrollJobStore } from './infra/job-store';
import { createLatestRateRead } from './infra/latest-rate';
import type { AfterValidation, ContestCorrectionWrite, PayoutGate } from './infra/ports';
import { createPostgresRateAlerts } from './infra/rate-alerts';
import { createDrizzlePayrollRateStore } from './infra/rate-store';
import { createDrizzlePayrollReadStore } from './infra/read-store';
import { createReportEstimate, type ShiftFactsRead } from './infra/report-estimate';
import { createPayrollRoutes, type RequireRole } from './infra/routes';
import { createDrizzlePayrollRuleStore } from './infra/rule-store';
import { createDrizzleSaleClaimStore, type EndedShiftsRead } from './infra/sale-claim-store';
import { createDrizzleSaleDecisionStore } from './infra/sale-decision-store';
import { createDrizzleSaleSignalStore } from './infra/sale-signal-store';
import type { PayInputReads } from './infra/snapshot';
import { createDrizzlePayrollValidationStore } from './infra/validation-store';
import { createWeekCommissionsRead } from './infra/week-commissions';

/**
 * Pay's `payroll.recalculate` for a period, in the caller's transaction: the planning enqueues it when it validates a
 * report, through the composition root (EQ-04). One key and one number of attempts for every writer.
 */
export { enqueuePayRecalculation, enqueuePayRecalculationOfSales } from './infra/recalculation-queue';
/** What the game reads of a member's pay, plugged into it by the composition root (ADR 0104 § 12, § 15): read only. */
export { payGameFactsUnscoped } from './infra/game-reads';
/** What the contractors' file reads of pay, plugged into it by the composition root (ARC-07). */
export { payReadsForContractors } from './infra/contractor-reads';

/**
 * What pay asks of the other modules of pay and what it gives them (ADR 0047 § 1): the composition root plugs
 * `invoicing`'s `PayoutGate` and the invoices' and the contractors' `AfterValidation` in, and `invoicing` writes the
 * correction of an upheld contest through `correctContest`.
 */
export type { AfterValidation, ContestCorrectionWrite, PayoutGate } from './infra/ports';
/** @public What pay reads of the other modules, plugged by the composition root (EQ-04, CRM-03). */
export type { PayInputReads } from './infra/snapshot';
/** @public What the estimate of a report reads of the planning, plugged by the composition root (reco 19). */
export type { ShiftFactsRead } from './infra/report-estimate';
export type { PayoutVerdict } from './domain/ports';
/** Refused to a member on their own pay or document: the owner never decides in their own name (`invoicing` too). */
export { PayrollOwnForbidden } from './domain/errors';
/**
 * How a statement's `counted` column reads, for the invoices that copy the entries a statement counted from the row
 * `payReadsForInvoicing.statementOf` gives them.
 */
export { CountedSchema } from './infra/read-store';

/** What the accountant's exports read of this module, in their transaction (ADR 0047 § 1, ARC-07). */
export { payReadsForAccounting } from './infra/accounting-reads';
/** What the invoices read of this module, in their transaction (ADR 0047 § 1, ARC-07). */
export { payReadsForInvoicing } from './infra/invoicing-reads';
/** Whether a period is closed at or after a given one, for the planning's pay rules (ADR 0084 § 2). */
export { payReadsForPayRules } from './infra/pay-rules-reads';
export type { StatementForInvoicing } from './infra/invoicing-reads';
/** @public What another door (the MCP, ADR 0026 § 1) reads of the statements. */
export type { PayrollStatementReads } from './application/statement-reads';
/** @public The person such a read is for. */
export type { PayStatementReader } from './application/statement-reads';
/** @public A period as that door reads it: its state, no amount of a member (decision A of 14/11). */
export type { PeriodState, StatementState, TeamSums } from './domain/statement-reads';
/** Public entry point of the `payroll` module (EQ-04, ADR 0002). Other modules import this file only. */
export interface PayrollModule {
  readonly name: 'payroll';
  /**
   * Mounted under `/v1` by the server: `/payroll/…` (contracts `payroll.ts`), and the estimate of a shift's report
   * (`/payroll/shifts/:shiftId/estimate`, contract `shift-reports.ts`, reco 19); `recentLogin` guards what validates,
   * pays or changes pay (EQ-15).
   */
  routes(requireRole: RequireRole, recentLogin: preValidationAsyncHookHandler): FastifyPluginAsyncZod;
  /**
   * The newest rate of a currency (ADR 0033), `null` before the first: the last ECB rate known, the one a draft of pay
   * keeps. Read under the reader's member context (`withMember`, policy `team_read`); the composition root gives it to
   * the Dashboard, which ranks its best fans with it and shows only its day.
   */
  readonly latestRate: (userId: UserId, currency: ForeignCurrency) => Promise<ExchangeRate | null>;
  /**
   * The statements of a period for a door other than the routes (ADR 0026 § 1, ADR 0105 § 4, the MCP): as the person,
   * under the same policies as the screen, never a creator's account (`role_forbidden`), cut to its state: no amount
   * of a member (decision A of 14/11), the team's sums only for a person who sees the whole team.
   */
  readonly reads: PayrollStatementReads;
  /**
   * What each chatter cost over the week starting `monday` (ADR 0194 § 2, items 4 and 7): his commission shared out
   * by the week's sales, an estimate. The owner's alone: anyone else reads `null`.
   */
  readonly weekCommissions: (
    userId: UserId,
    week: { readonly monday: string; readonly from: Date; readonly to: Date },
  ) => Promise<WeekCommissions | null>;
  /** The adjustments of an upheld contest's correction, in `invoicing`'s transaction (ADR 0039 § 3). */
  readonly correctContest: ContestCorrectionWrite;
  readonly jobs: {
    /**
     * `payroll.recalculate` (ADR 0032): the drafts of a period, and those of the team's first open period when it is
     * closed. A period that cannot be computed yet (a missing rate) is logged, never guessed.
     */
    readonly recalculate: (period: PayPeriod, logger: JobLogger) => Promise<RecalculationOutcome[]>;
    /** `payroll.recalculate_open`: every open period up to the current one, each hour. */
    readonly recalculateOpen: (logger: JobLogger) => Promise<RecalculationOutcome[]>;
    /**
     * `payroll.fetch_exchange_rates` (ADR 0033): the ECB's last 90 days, each day written once; then
     * `exchange_rate_overdue`, once a day, for a currency without a rate for more than two weekdays (in production,
     * also one that never got a rate).
     */
    readonly fetchExchangeRates: (logger: JobLogger) => Promise<RateFetchOutcome>;
  };
}

export interface PayrollDeps {
  /** Application role: what a member reads runs through `withMember`. */
  readonly db: Database;
  /**
   * Admin role, for the jobs, which read every creator's reports (ADR 0023 § Paie), and for the one check of a closing
   * that the member who validates read every report it counts (ADR 0032).
   */
  readonly adminDb: Database;
  /** What pay reads of the planning, the team and the creators, from their `index.ts`. */
  readonly reads: PayInputReads;
  /** The shift of a report as the estimate reads it (reco 19): the `scheduling` module's `pay.shiftFacts`. */
  readonly shiftFacts: ShiftFactsRead;
  /** A member's ended shifts, for « J'ai été décisif sur une vente » (ADR 0101 § 18): `scheduling`'s `pay.endedShifts`. */
  readonly endedShifts: EndedShiftsRead;
  readonly now?: () => Date;
  /** The ECB is reached through it (ADR 0033); the global `fetch` unless a test gives a fake one. */
  readonly fetch?: GetLike;
  /**
   * Production only (composition root): when the rate job was first scheduled, so that a currency that never got a
   * rate is alerted too (ADR 0033). `null` elsewhere.
   */
  readonly rateJobSince: RateJobSince | null;
  /** Whether a transfer may go, and the open documents of a member who left: `invoicing`'s (ADR 0047 § 1). */
  readonly payouts: PayoutGate;
  /** What a validation or a transfer enqueues for the invoices and the contractors' file (ADR 0047 § 1). */
  readonly afterValidation: AfterValidation;
}

export function createPayrollModule(deps: PayrollDeps): PayrollModule {
  const now = deps.now ?? (() => new Date());
  const jobStore = createDrizzlePayrollJobStore(deps.adminDb, deps.reads, now);
  const readStore = createDrizzlePayrollReadStore(deps.db, deps.adminDb, deps.reads, now, deps.payouts);
  const reads = createPayrollReads(readStore, now);
  const validation = createPayrollValidation(
    createDrizzlePayrollValidationStore(
      deps.db,
      deps.adminDb,
      deps.reads,
      now,
      deps.payouts,
      deps.afterValidation,
    ),
    reads,
  );
  const entries = createPayrollEntries(
    createDrizzlePayrollEntryStore(deps.db, deps.reads, now, deps.payouts, deps.afterValidation),
    reads,
  );
  const rules = createDrizzlePayrollRuleStore(deps.db, deps.reads, now);
  const decisions = createDrizzleSaleDecisionStore(deps.db, deps.reads);
  const signals = createDrizzleSaleSignalStore(deps.db, deps.adminDb, deps.reads, now);
  const claims = createDrizzleSaleClaimStore(deps.db, deps.reads, deps.endedShifts, now);
  const rateJob = {
    source: createEcbSource({ fetch: deps.fetch ?? ((url, init) => fetch(url, init)) }),
    store: createDrizzlePayrollRateStore(deps.adminDb),
    alerts: createPostgresRateAlerts(deps.adminDb),
    since: deps.rateJobSince,
    now,
  };
  return {
    name: 'payroll',
    routes: (requireRole, recentLogin) =>
      createPayrollRoutes(
        reads,
        validation,
        entries,
        rules,
        decisions,
        signals,
        claims,
        createReportEstimate(deps.db, deps.reads.members, deps.shiftFacts),
        requireRole,
        recentLogin,
      ),
    latestRate: createLatestRateRead(deps.db),
    reads: createPayrollStatementReads(readStore),
    weekCommissions: createWeekCommissionsRead(deps.db),
    correctContest: (tx, actor, correction) => writeContestCorrection(tx, deps.reads, now, actor, correction),
    jobs: {
      recalculate: (period, logger) => createRecalculation(jobStore, logger, now).recalculate(period),
      recalculateOpen: (logger) => createRecalculation(jobStore, logger, now).recalculateOpen(),
      fetchExchangeRates: (logger) => fetchExchangeRates(rateJob, logger),
    },
  };
}
