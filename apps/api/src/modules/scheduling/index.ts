import {
  payPeriodAt,
  type CreatorId,
  type CreatorPlanned,
  type PayPeriod,
  type Platform,
  type PlatformAccountId,
  type ShiftId,
  type UserId,
  type WeekToFill,
} from '@impera/contracts';
import { withAdmin, type Database, type Transaction } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createAgencyRatesService } from './application/agency-rates';
import { createCalendarService } from './application/calendar';
import { createCalendarLinkService } from './application/calendar-feed';
import { createShiftFeedbackService } from './application/feedback';
import { createLeaveService } from './application/leaves';
import { makeShifts } from './application/make-shifts';
import { createPayRulesService } from './application/pay-rules';
import { remindReports, type ReportRemindersRun } from './application/report-reminders';
import { createShiftReportService } from './application/reports';
import { createSchedulingService } from './application/scheduling';
import { createSwapService } from './application/swaps';
import { createSchedulingReads, type SchedulingReads } from './application/team-reads';
import { readWeekToFill } from './application/week-to-fill';
import { incidentNotices, type IncidentSource } from './domain/incident-notice';
import type { CreatorAgendaFeed, CreatorDirectory, JobLogger, Notify, OnShift } from './domain/ports';
import type { ShiftFactsForPay } from './domain/reports';
import { calendarDayIn } from './domain/time';
import { createDrizzleAgencyRatesStore } from './infra/agency-rates-store';
import { createDrizzleAgencyShareCheck, type SalesTotalsRead } from './infra/agency-share-check';
import { createDrizzleAvailabilityStore } from './infra/availability-store';
import { createDrizzleCalendarLinkStore } from './infra/calendar-link-store';
import { createDrizzleCalendarReads } from './infra/calendar-reads';
import { createDrizzleColleagueReads } from './infra/colleague-reads';
import {
  createCreatorOnDutyRoutes,
  createDrizzleCreatorAccountShifts,
  createDrizzleCreatorShiftsFeed,
  createDrizzleCreatorOnDuty,
} from './infra/creator-on-duty';
import { createExtensionCheckInRoutes, type LinkUser } from './infra/extension-routes';
import { createDrizzleShiftFeedbackStore, type ShiftActivityReader } from './infra/feedback-store';
import { ownValidatedShiftsForGame, type ValidatedShiftForGame } from './infra/game-reads';
import { createDrizzleIncidentNoticeReads } from './infra/incident-notice-reads';
import { createDrizzleLeaveStore } from './infra/leave-store';
import { createDrizzleNotTakenCheck } from './infra/not-taken-check';
import {
  accessMarginMinutesForPay,
  accountSourcesForPay,
  reportsAwaitingReviewScoped,
  shiftsForPay,
  validatedReportsScoped,
  validatedReportsUnscoped,
  type AccountSourceForPay,
  type CreatorReportsForPay,
  type EnqueuePayRecalculation,
  type ShiftForPay,
  type ValidatedReportForPay,
} from './infra/pay-reads';
import {
  createDrizzlePayRulesStore,
  type PeriodClosedFrom,
  type SwitchFactsRead,
} from './infra/pay-rules-store';
import { createDrizzlePlanningAdmin, createDrizzlePlanningStore } from './infra/planning-store';
import type { ShiftSalesReader } from './infra/report-check';
import { createDrizzleReportReminderSource } from './infra/report-reminders';
import { createDrizzleShiftReportStore } from './infra/report-store';
import { createSchedulingRoutes, type RequireRole } from './infra/routes';
import { agencyTimeZone, sessionReminderClock } from './infra/rows';
import { createDrizzleSwapStore } from './infra/swap-store';
import { createDrizzleUncoveredCheck } from './infra/uncovered-check';

/** @public The accounts the automatic sales check compares (CRM-04 b3), read on the job's admin connection. */
export { salesCheckReads } from './infra/sales-check-reads';
/**
 * Those of a chatter's creators whose access window is open now (ADR 0025, EQ-13), read as him at each request: the
 * session of every route (`auth.ts`) asks it, so it needs nothing but the app connection.
 */
export { createShiftAccessReader, type ShiftCreators } from './infra/access-window';
/** What the game reads of the planning, plugged into it by the composition root (ADR 0104 § 13): read only. */
export { shiftsForGameUnscoped, validatedShiftsForGameUnscoped } from './infra/game-reads';
/** @public An account the automatic sales check compares: its platform and its rules' currency. */
export type { DetectedAccountForCheck } from './domain/sales-checks';
/** @public What pay's estimate of a report reads of its shift (reco 19). */
export type { ShiftFactsForPay } from './domain/reports';

/** @public One of a member's ended shifts, as pay reads it for a claim on a sale (ADR 0101 § 18). */
export interface EndedShiftForPay {
  readonly shiftId: ShiftId;
  readonly creatorId: CreatorId;
  readonly creatorName: string;
  readonly platformAccountId: PlatformAccountId;
  readonly platform: Platform;
  readonly handle: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly period: PayPeriod;
}
/** @public What another door (the MCP, ADR 0026 § 1) reads of the planning and the reports. */
export type { SchedulingReads } from './application/team-reads';
/** @public A shift as that door reads it. */
export type { ListedShift } from './application/team-reads';
/** @public A report as that door reads it, without a text a person wrote. */
export type { ListedShiftReport } from './application/team-reads';
/** @public Who is on shift at a moment, as that door reads it: by name, never the account nor the margin. */
export type { OnShiftNow } from './application/team-reads';
/** @public The person such a read is for. */
export type { ScheduleReader } from './application/team-reads';
/** @public The creators such a read is confined to. */
export type { CreatorBound } from './domain/team-reads';

/** Public entry point of the `scheduling` module (EQ-02, ADR 0002). Other modules import this file only. */
export interface SchedulingModule {
  readonly name: 'scheduling';
  /**
   * Mounted under `/v1` by the server: `/scheduling/…` (contracts `scheduling.ts`, `shift-reports.ts` and `shift-feedback.ts`),
   * `/team/pay-rules` (contract `pay-rules.ts`): the reports read an account's rules in their own transaction, and
   * `/creators/:creatorId/agency-rates` (contract `agency-rates.ts`, CR-04): the agency's percentage of a creator.
   * `recentLogin` guards the writes of rates (EQ-15).
   */
  routes(requireRole: RequireRole, recentLogin: preValidationAsyncHookHandler): FastifyPluginAsyncZod;
  /**
   * The extension's door (Charles 06/12, « Oui aux trois »): `POST /scheduling/extension/shifts/:shiftId/check-in`,
   * the CRM's « Je prends mon poste » with the person's extension link (ADR 0109 § 8).
   */
  extensionRoutes(linkUser: LinkUser): FastifyPluginAsyncZod;
  /**
   * `onShift` (contract `scheduling.ts`): who is on shift on the creator's accounts at `at`, without the margin, read
   * from the database at each call. For the routing of a « sale » handover (EQ-13), which never goes to a chatter who
   * is only in their margin. Read as the system, for whoever asks: another door reads `reads.onShiftNow`, as the person.
   */
  onShift(creatorId: CreatorId, at: Date): Promise<OnShift[]>;
  /**
   * The daily reminder to reconnect the AI's platform sessions (décision du 27/11/2026), read as the system for
   * `alerts.remind_sessions`: the agency's minute (18 h until the owner sets one) and its clock.
   */
  sessionReminderClock(): Promise<{ readonly minute: number; readonly timeZone: string }>;
  /**
   * The shifts, the reports and who is on shift now for a door other than the routes (ADR 0026 § 1, the MCP): as the
   * person, under the same policies as the screen, confined to the creators named, never a creator's account
   * (`role_forbidden`). Read only.
   */
  readonly reads: SchedulingReads & {
    /**
     * The créneaux of [`from`, `to`) still to fill, by creator (ADR 0194 § 2, item 9): the owner's alone, for his
     * weekly review, `null` for anyone else.
     */
    weekToFill(userId: UserId, range: { readonly from: Date; readonly to: Date }): Promise<WeekToFill | null>;
  };
  /**
   * What the game reads of an account's own validated reports (ADR 0118): as that account, creator by creator, under
   * the policies of its reports. Read only.
   */
  readonly game: {
    readonly ownValidatedShifts: (userId: UserId) => Promise<ValidatedShiftForGame[]>;
  };
  /**
   * What still plans someone on her now (ADR 0071 § 2): her shifts not over and her weekly templates still running,
   * read as the system. She is archived only when both are zero.
   */
  planned(creatorId: CreatorId): Promise<CreatorPlanned>;
  /**
   * What pay reads of the planning (EQ-04), in pay's own transaction, given by the composition root: the validated
   * reports up to a period, each with its account's rules for the period it was made in, on every creator (pay's job,
   * admin connection) or creator by creator as the validating member reads them (ADR 0032), the reports still waiting
   * for review, and the agency's zone the periods follow. A validated report enqueues `payroll.recalculate`.
   */
  readonly pay: {
    readonly validatedReportsUnscoped: (tx: Transaction, upTo: PayPeriod) => Promise<ValidatedReportForPay[]>;
    readonly validatedReportsScoped: (
      tx: Transaction,
      creatorIds: readonly string[],
      upTo: PayPeriod,
    ) => Promise<CreatorReportsForPay[]>;
    readonly reportsAwaitingReviewScoped: (
      tx: Transaction,
      creatorIds: readonly string[],
      after: PayPeriod | null,
      upTo: PayPeriod,
    ) => Promise<number>;
    readonly agencyTimeZone: (tx: Transaction) => Promise<string>;
    /**
     * For the sales pay counts (CRM-03, ADR 0050 §§ 5, 8), in pay's transaction and under its policies (admin for the
     * job, creator by creator for a validation): every account's dated rules with its platform, the shifts on some
     * accounts over a range, cancelled ones left out, and the access margin around a shift.
     */
    readonly accountSources: (tx: Transaction) => Promise<AccountSourceForPay[]>;
    readonly shifts: (
      tx: Transaction,
      platformAccountIds: readonly PlatformAccountId[],
      from: Date,
      to: Date,
    ) => Promise<ShiftForPay[]>;
    readonly accessMarginMinutes: (tx: Transaction) => Promise<number>;
    /**
     * For the estimate of a report (reco 19), in a transaction of its own as `actor`: the shift's member, period and
     * rules in force, read as the report's panel reads them. The shift's member, the owner or an active manager; 404
     * `shift_not_found`, 403 `shift_report_forbidden` to anyone else.
     */
    readonly shiftFacts: (actor: UserId, shiftId: ShiftId) => Promise<ShiftFactsForPay>;
    /**
     * For « J'ai été décisif sur une vente » (ADR 0101 § 18), in a transaction of its own as `actor`: his own shifts
     * not cancelled, begun since `since` and ended by now (their stop when stopped), the newest first, with the account
     * and the pay period each starts in. Empty for an account with no member row.
     */
    readonly endedShifts: (actor: UserId, since: Date) => Promise<EndedShiftForPay[]>;
  };
  readonly jobs: {
    /**
     * `scheduling.make_shifts`: the shifts every running template makes ahead; how many were new. A template that
     * fails is logged (`warn`) and tried again next hour, the others are made.
     */
    readonly makeShifts: (logger: JobLogger) => Promise<number>;
    /**
     * `scheduling.lapse_swaps` (ADR 0031): the proposals whose shift started, was cancelled, or changed hands or
     * hours lapse; how many. Enqueued after each acceptance and revert, and every quarter of an hour.
     */
    readonly lapseSwaps: () => Promise<number>;
    /**
     * `scheduling.check_agency_shares` (CRM-04 lot d3), on the 2nd and the 17th: each creator's part read on the
     * platform against her agency percentage over the fortnight just over, then the agency's share read on the
     * platform against the fortnight before (ADR 0054 § 5); how many `agency_share_mismatch` and
     * `agency_share_changed` were new. It changes no amount.
     */
    readonly checkAgencyShares: (correlationId: string) => Promise<number>;
    /**
     * `scheduling.check_uncovered` (ADR 0094 § 1, lot a), every five minutes: the créneaux that began with nobody
     * answering on an account a fan wrote to in the last 24 hours, one `account_uncovered` each; how many were new.
     * It changes no shift, no mode and no pay.
     */
    readonly checkUncovered: (correlationId: string) => Promise<number>;
    /**
     * `scheduling.check_not_taken` (ADR 0094 § 1, lot b), every five minutes: the shifts whose member has not taken them
     * the agency's delay after their start, one `shift_not_taken` each; how many were new. Nothing while no delay is
     * set. It changes no shift and no pay.
     */
    readonly checkNotTaken: (correlationId: string) => Promise<number>;
    /**
     * `scheduling.check_reports` (ADR 0073 § 4), every five minutes: the submitted reports whose complete check against
     * the platform is within the threshold, validated in the name of the automatic check, each under the lock (member,
     * period) at the version it was found at. Replayable: it changes no amount and validates nothing twice.
     */
    readonly checkReports: () => Promise<{ checked: number; validated: number }>;
    /**
     * `scheduling.remind_reports` (ADR 0077), every five minutes: the member of a shift ended without its report is
     * reminded on his phone, 15 minutes after the end, then 12 hours after; each reminder rings once. Null when push is
     * off: the agency's « Relancer » stays.
     */
    readonly remindReports: (() => Promise<ReportRemindersRun>) | null;
    /**
     * `scheduling.notify_incident` (trous béants n° 1), queued by a feedback or a report (L08-A01) with an incident: the owners and the
     * active managers of its creator told on their phone, once each; how many rang. Null when push is off: the
     * incident still leads Équipe › Rapports.
     */
    readonly notifyIncident: ((source: IncidentSource, creatorId: CreatorId) => Promise<number>) | null;
  };
}

export interface SchedulingDeps {
  /** Application role: the planning's policies run through `withMember` and `withTenantMember`. */
  readonly db: Database;
  /**
   * Admin role, for what crosses creators only: a member's own shifts on every creator (Aujourd'hui), the creator of
   * a shift, template, swap, report or account before entering her, the shift in the way of a conflict, a colleague's name, colour and
   * shifts once the policies let the reader see them (ADR 0031), and the jobs.
   */
  readonly adminDb: Database;
  /** The creators that exist, with their names (the `persona` module's directory). */
  readonly creators: CreatorDirectory;
  /** Pay's `payroll.recalculate` for a period, which a validated report enqueues (the `payroll` module's, EQ-04). */
  readonly enqueuePayRecalculation: EnqueuePayRecalculation;
  /**
   * What the switch of an account to `detected` rests on (ADR 0050 § 8, CRM-03): the `connectors` module's
   * `salesFeedSwitchReads.switchFactsOf`, read in the pay rules' own transaction.
   */
  readonly switchFactsOf: SwitchFactsRead;
  /**
   * Whether pay closed a period at or after a given one (ADR 0084 § 2): the `payroll` module's
   * `payReadsForPayRules.closedFrom`, read in the pay rules' own transaction before rules start with the checked
   * fortnight.
   */
  readonly periodClosedFrom: PeriodClosedFrom;
  /**
   * A creator's sales totals (CRM-04): the `connectors` module's `salesFeedTotals.totalsOf`, read on the admin
   * connection by the agency percentages' check (lot d3), and as the owner for the agency's share read on the
   * register (ADR 0054 § 4).
   */
  readonly salesTotalsOf: SalesTotalsRead;
  /**
   * What the platform read during a shift (ADR 0073): the `connectors` module's `salesFeedReadsForReports.shiftSales`,
   * read in the reports' own transaction.
   */
  readonly shiftSalesOf: ShiftSalesReader;
  /**
   * What the conversations say of a shift (ADR 0170 § 1): the `conversations` module's
   * `conversationReadsForShifts.activity`, read in the feedback's own transaction for its figures.
   */
  readonly shiftActivityOf: ShiftActivityReader;
  /** A creator's agenda in her calendar link's feed (CR-05 lot c2): the `creator-tasks` module's `feedOf`. */
  readonly creatorAgendaFeed: CreatorAgendaFeed;
  /**
   * A push notification for an account (ADR 0077): the `notifications` module's `notify`, which the reports' reminders
   * ring through; null when push is off.
   */
  readonly notify: Notify | null;
  readonly now?: () => Date;
}

export function createSchedulingModule(deps: SchedulingDeps): SchedulingModule {
  const now = deps.now ?? (() => new Date());
  const { notify } = deps;
  const admin = createDrizzlePlanningAdmin(deps.adminDb);
  const colleagues = createDrizzleColleagueReads(deps.adminDb);
  const planning = createDrizzlePlanningStore(deps.db, deps.adminDb);
  const calendarReads = createDrizzleCalendarReads(deps.db);
  const incidentReads = createDrizzleIncidentNoticeReads(deps.adminDb);
  const shareCheck = createDrizzleAgencyShareCheck(deps.adminDb, deps.salesTotalsOf, deps.notify);
  const uncoveredCheck = createDrizzleUncoveredCheck(deps.adminDb);
  const notTakenCheck = createDrizzleNotTakenCheck(deps.adminDb);
  const reportStore = createDrizzleShiftReportStore(
    deps.db,
    deps.adminDb,
    deps.enqueuePayRecalculation,
    deps.shiftSalesOf,
  );
  const feedbackStore = createDrizzleShiftFeedbackStore(deps.db, deps.adminDb, {
    shiftSalesOf: deps.shiftSalesOf,
    activityOf: deps.shiftActivityOf,
  });
  const services = {
    scheduling: createSchedulingService(planning, admin, deps.creators, now, (actor, at) =>
      feedbackStore.owed(actor, at),
    ),
    calendar: createCalendarService(calendarReads, deps.creators, now),
    calendarLinks: createCalendarLinkService(
      createDrizzleCalendarLinkStore(deps.adminDb),
      calendarReads,
      deps.creators,
      deps.creatorAgendaFeed,
      createDrizzleCreatorShiftsFeed(deps.db),
      now,
    ),
    leaves: createLeaveService(
      createDrizzleLeaveStore(deps.db),
      async () => (await deps.creators.list()).map((creator) => creator.id),
      now,
    ),
    availability: createDrizzleAvailabilityStore(deps.db),
    swaps: createSwapService(
      createDrizzleSwapStore(deps.db, deps.adminDb, colleagues),
      colleagues,
      deps.creators,
      now,
    ),
    reports: createShiftReportService(reportStore, deps.creators, now),
    feedback: createShiftFeedbackService(feedbackStore, deps.creators, now),
    payRules: createPayRulesService(
      createDrizzlePayRulesStore(deps.db, deps.adminDb, {
        switchFactsOf: deps.switchFactsOf,
        periodClosedFrom: deps.periodClosedFrom,
        enqueuePayRecalculation: deps.enqueuePayRecalculation,
        salesTotalsOf: deps.salesTotalsOf,
      }),
      deps.creators,
      now,
    ),
    agencyRates: createAgencyRatesService(
      createDrizzleAgencyRatesStore(deps.db, deps.salesTotalsOf),
      deps.creators,
      now,
    ),
  };
  return {
    name: 'scheduling',
    onShift: (creatorId, at) => admin.onShiftUnscoped(creatorId, at),
    sessionReminderClock: () => withAdmin(deps.adminDb, sessionReminderClock),
    reads: {
      ...createSchedulingReads(planning, reportStore, deps.creators, now),
      weekToFill: (userId, range) =>
        readWeekToFill({ planning, calendar: services.calendar, creators: deps.creators }, userId, range),
    },
    game: {
      ownValidatedShifts: async (userId) =>
        ownValidatedShiftsForGame(
          deps.db,
          userId,
          (await deps.creators.list()).map((creator) => creator.id),
        ),
    },
    planned: async (creatorId) => {
      const at = now();
      const { timeZone } = await admin.settingsUnscoped();
      return admin.plannedUnscoped(creatorId, at, calendarDayIn(at, timeZone));
    },
    pay: {
      validatedReportsUnscoped,
      validatedReportsScoped,
      reportsAwaitingReviewScoped,
      agencyTimeZone,
      accountSources: accountSourcesForPay,
      shifts: shiftsForPay,
      accessMarginMinutes: accessMarginMinutesForPay,
      shiftFacts: async (actor, shiftId) => {
        const { shift, period, rules } = await reportStore.context(actor, shiftId, now());
        return { memberId: shift.memberId, period, rules };
      },
      endedShifts: async (actor, since) => {
        const at = now();
        const { timeZone } = await admin.settingsUnscoped();
        const creators = await deps.creators.list();
        const mine = await planning.memberShifts(
          actor,
          creators.map((creator) => creator.id),
          since,
        );
        if (mine === null) return [];
        const names = new Map(creators.map((creator) => [creator.id, creator.displayName]));
        return mine.shifts
          .filter((shift) => shift.startsAt >= since && (shift.stoppedAt ?? shift.endsAt) <= at)
          .toSorted((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
          .map((shift) => ({
            shiftId: shift.id,
            creatorId: shift.creatorId,
            creatorName: names.get(shift.creatorId) ?? '—',
            platformAccountId: shift.platformAccountId,
            platform: shift.platform,
            handle: shift.handle,
            startsAt: shift.startsAt,
            endsAt: shift.stoppedAt ?? shift.endsAt,
            period: payPeriodAt(shift.startsAt, timeZone),
          }));
      },
    },
    extensionRoutes: (linkUser) => createExtensionCheckInRoutes(services.scheduling, linkUser),
    routes: (requireRole, recentLogin) => async (app, options) => {
      await createSchedulingRoutes(services, requireRole, recentLogin)(app, options);
      // Her « qui est en poste » (CR-02) and her accounts' shifts in her Agenda (CR-05 c3): the creator's own door,
      // never the team's routes.
      await createCreatorOnDutyRoutes(
        { onDuty: createDrizzleCreatorOnDuty(deps.db), shifts: createDrizzleCreatorAccountShifts(deps.db) },
        requireRole,
        now,
      )(app, options);
    },
    jobs: {
      makeShifts: (logger) => makeShifts(admin, logger, now()),
      lapseSwaps: () => colleagues.lapseSwapsUnscoped(now()),
      checkAgencyShares: (correlationId) => shareCheck.run(now(), correlationId),
      checkUncovered: (correlationId) => uncoveredCheck.run(now(), correlationId),
      checkNotTaken: (correlationId) => notTakenCheck.run(now(), correlationId),
      checkReports: () => services.reports.checkReports(),
      remindReports:
        notify === null
          ? null
          : () => remindReports({ source: createDrizzleReportReminderSource(deps.adminDb), notify }, now),
      notifyIncident:
        notify === null
          ? null
          : async (source, creatorId) => {
              const read = await incidentReads.factsUnscoped(source, creatorId);
              if (read === null) return 0;
              let rang = 0;
              for (const request of incidentNotices(read.facts, read.recipients)) {
                if ((await notify(request, now())) === 'rang') rang += 1;
              }
              return rang;
            },
    },
  };
}
