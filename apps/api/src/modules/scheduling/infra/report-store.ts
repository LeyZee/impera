import {
  CreatorIdSchema,
  CurrencySchema,
  SHIFT_REPORT_OPENS_BEFORE_END_MINUTES,
  nextPayPeriod,
  PayPeriodSchema,
  payRulesFor,
  PlatformAccountIdSchema,
  ShiftIdSchema,
  ShiftReportIdSchema,
  ShiftReportReviewKindSchema,
  ShiftReportStatusSchema,
  TeamMemberIdSchema,
  UserIdSchema,
  AuditEntryIdSchema,
  DomainError,
  newId,
  SHIFT_REPORT_CHECK_LATE_MINUTES,
  type EarningsSource,
  type PayPeriod,
  type ReportGapThreshold,
  type ShiftReportId,
  type TeamScope,
} from '@impera/contracts';
import {
  and,
  enterCreator,
  eq,
  inArray,
  lockMemberPeriod,
  onCreatorList,
  schema,
  sql,
  SNAPSHOT_READ,
  withAdmin,
  withMember,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import {
  OwnerOnly,
  PlatformAccountNotFound,
  ShiftNotFound,
  ShiftReportChanged,
  ShiftReportConflict,
  ShiftReportExists,
  ShiftReportForbidden,
  ShiftReportInvalid,
  ShiftIncidentForbidden,
  ShiftReportNotFound,
  ShiftReportValidated,
} from '../domain/errors';
import type { ShiftReportStore, StoredAccount, StoredShift, StoredShiftReport } from '../domain/ports';
import { assertGapAnswered, validatesByItself } from '../domain/report-check';
import {
  assertChanges,
  assertDecidable,
  assertDeclarable,
  assertReportOpen,
  assertReportValues,
  assertReviews,
  assertTotalHolds,
  earningsSourceFor,
  isAgency,
  makerOf,
  shiftPeriod,
  type RatedRulesRow,
  type Reader,
} from '../domain/reports';
import { DEFAULT_SCHEDULING_SETTINGS } from '../domain/shifts';
import { addMinutes, wallClockToInstant } from '../domain/time';

import { enqueueIncidentNotice } from './feedback-store';
import { platformVatRead, type EnqueuePayRecalculation } from './pay-reads';
import { checkOf, checkSettingsIn, type ShiftSalesReader } from './report-check';
import {
  agencyTimeZone,
  audit,
  creatorOfUnscoped,
  memberColumns,
  ownMemberId,
  pgErrorOf,
  RatedRulesRowSchema,
  reportSource,
  sessionReminderClock,
  shiftColumns,
  StoredAccountSchema,
  toMember,
  toShift,
} from './rows';

const {
  accountPayRules,
  auditLog,
  platformAccounts,
  salesFeedCursors,
  schedulingSettings,
  shiftReportIncidentSteps,
  shiftReports,
  shifts,
  teamMembers,
} = schema;

/**
 * The automatic check reads its candidates a page at a time, in its own admin transaction each: a run goes through
 * them all, so the reports a person still has to decide (a gap, a member not linked) never hide a newer one.
 */
const CHECK_PAGE = 200;

/** When its incident was first looked at: « Vu », or « Réglé » said straight away (recette L08-A01). */
const incidentSeenAt = sql`(select min(s.said_at) from shift_report_incident_steps s where s.shift_report_id = ${shiftReports.id})`;
const incidentResolvedAt = sql`(select s.said_at from shift_report_incident_steps s where s.shift_report_id = ${shiftReports.id} and s.step = 'resolved')`;

const reportColumns = {
  id: shiftReports.id,
  shiftId: shiftReports.shiftId,
  creatorId: shiftReports.creatorId,
  platformAccountId: shiftReports.platformAccountId,
  memberId: shiftReports.memberId,
  period: shiftReports.period,
  correctsId: shiftReports.correctsId,
  amountMinor: shiftReports.amountMinor,
  currency: shiftReports.currency,
  comment: shiftReports.comment,
  incident: shiftReports.incident,
  status: shiftReports.status,
  version: shiftReports.version,
  byAgency: shiftReports.byAgency,
  submittedBy: shiftReports.submittedBy,
  submittedAt: shiftReports.submittedAt,
  reviewedAt: shiftReports.reviewedAt,
  reviewNote: shiftReports.reviewNote,
  reviewKind: shiftReports.reviewKind,
  explanation: shiftReports.explanation,
  reviewCheck: shiftReports.reviewCheck,
  createdAt: shiftReports.createdAt,
  incidentSeenAt,
  incidentResolvedAt,
};

const ReportRowSchema = z.object({
  id: ShiftReportIdSchema,
  shiftId: ShiftIdSchema,
  creatorId: CreatorIdSchema,
  platformAccountId: PlatformAccountIdSchema,
  memberId: TeamMemberIdSchema,
  period: PayPeriodSchema,
  correctsId: ShiftReportIdSchema.nullable(),
  amountMinor: z.number().int(),
  currency: CurrencySchema,
  comment: z.string().nullable(),
  incident: z.string().nullable(),
  status: ShiftReportStatusSchema,
  version: z.number().int(),
  byAgency: z.boolean(),
  submittedBy: UserIdSchema,
  submittedAt: z.date(),
  reviewedAt: z.date().nullable(),
  reviewNote: z.string().nullable(),
  reviewKind: ShiftReportReviewKindSchema.nullable(),
  explanation: z.string().nullable(),
  /** Parsed by `checkOf` through `ReviewCheckSchema`, once validated. */
  reviewCheck: z.unknown(),
  createdAt: z.date(),
  // Read through a subquery: Postgres gives the instant back as text there.
  incidentSeenAt: z.coerce.date().nullable(),
  incidentResolvedAt: z.coerce.date().nullable(),
});

/** A report as stored, before its check against the platform is attached (`withChecks`). */
type ReportRow = z.infer<typeof ReportRowSchema>;

const toReport = (row: unknown): ReportRow => ReportRowSchema.parse(row);

const accountColumns = {
  id: platformAccounts.id,
  creatorId: platformAccounts.creatorId,
  platform: platformAccounts.platform,
  handle: platformAccounts.handle,
};

const byCreation = (
  a: { readonly createdAt: Date; readonly id: string },
  b: { readonly createdAt: Date; readonly id: string },
): number => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

/** The report as the policies show it, locked when it is about to change. */
async function readReport(
  tx: Transaction,
  id: string,
  lock: 'for update' | null = null,
): Promise<ReportRow | null> {
  const query = tx.select(reportColumns).from(shiftReports).where(eq(shiftReports.id, id));
  const [row] = lock === null ? await query : await query.for('update');
  return row === undefined ? null : toReport(row);
}

/** The shift's report and its corrections, oldest first. */
async function reportsOfShift(tx: Transaction, shiftId: string): Promise<ReportRow[]> {
  const rows = await tx.select(reportColumns).from(shiftReports).where(eq(shiftReports.shiftId, shiftId));
  return rows.map(toReport).toSorted(byCreation);
}

/** A shift as the policies show it, cancelled ones read too; `null` when hidden. */
async function shiftOf(tx: Transaction, id: string): Promise<(StoredShift & { cancelled: boolean }) | null> {
  const [row] = await tx
    .select({ ...shiftColumns, cancelledAt: shifts.cancelledAt })
    .from(shifts)
    .where(eq(shifts.id, id));
  return row === undefined ? null : { ...toShift(row), cancelled: row.cancelledAt !== null };
}

const SHIFT_MOVED = 'Ce shift a changé pendant l’envoi : relis-le avant de faire son rapport';

/**
 * The shift read again, as its report was decided on: cancelled, it is no longer found; with another member or another
 * start, the report would be under a lock, or in a period, that are not its own.
 */
async function shiftAsSeen(tx: Transaction, seen: StoredShift): Promise<StoredShift> {
  const shift = await shiftOf(tx, seen.id);
  if (shift === null || shift.cancelled) throw new ShiftNotFound();
  if (shift.memberId !== seen.memberId || shift.startsAt.getTime() !== seen.startsAt.getTime()) {
    throw new ShiftReportChanged(SHIFT_MOVED);
  }
  return shift;
}

/** The account's pay rules, every period, with what pay takes off a gross (the estimate of a report, reco 19). */
async function rulesOf(tx: Transaction, platformAccountId: string): Promise<RatedRulesRow[]> {
  const rows = await tx
    .select({
      fromPeriod: accountPayRules.fromPeriod,
      currency: accountPayRules.currency,
      earningsSource: accountPayRules.earningsSource,
      vatBps: accountPayRules.vatBps,
      platformFeeBps: accountPayRules.platformFeeBps,
    })
    .from(accountPayRules)
    .where(eq(accountPayRules.platformAccountId, platformAccountId));
  return rows.map((row) => RatedRulesRowSchema.parse(row));
}

/** The pay rules of each of `platformAccountIds`, every period, as `rulesOf` reads them. */
async function rulesByAccount(
  tx: Transaction,
  platformAccountIds: readonly string[],
): Promise<Map<string, RatedRulesRow[]>> {
  const rules = new Map<string, RatedRulesRow[]>();
  for (const id of new Set(platformAccountIds)) rules.set(id, await rulesOf(tx, id));
  return rules;
}

/** Where pay reads `platformAccountId`'s amounts for `period`, from the rules read (`earningsSourceFor`). */
const sourceIn = (
  rules: ReadonlyMap<string, readonly RatedRulesRow[]>,
  platformAccountId: string,
  period: PayPeriod,
): EarningsSource | null => earningsSourceFor(rules.get(platformAccountId) ?? [], period);

const readerIn = async (tx: Transaction, userId: string, scope: TeamScope): Promise<Reader> => ({
  userId,
  scope,
  memberId: await ownMemberId(tx, userId),
});

/**
 * The reader in one creator (Charles, 27/11/2026): an active manager is the agency for the creators of his list only
 * (`onCreatorList`, as the feedbacks and her sales). Off her list he reads and writes as any member there: the reports
 * of his own shifts, never a colleague's, and he reviews nothing.
 */
const readerInCreator = async (
  tx: Transaction,
  userId: string,
  scope: TeamScope,
  creatorId: string,
): Promise<Reader> => {
  const reader = await readerIn(tx, userId, scope);
  return scope === 'agency' && !(await onCreatorList(tx, userId, creatorId))
    ? { ...reader, scope: 'self' }
    : reader;
};

/** The instants a period covers in the agency's zone: from its first midnight to the next period's. */
function periodSpan(period: PayPeriod, timeZone: string): { from: Date; to: Date } {
  return {
    from: wallClockToInstant(period, 0, timeZone),
    to: wallClockToInstant(nextPayPeriod(period), 0, timeZone),
  };
}

/**
 * The end-of-shift reports through `withTenantMember` in the shift's creator (EQ-03): the policies decide who reads
 * and writes each row, the module's rules run in the same transaction, and every write takes the lock (member,
 * period) of ADR 0023 § Paie before it locks any row, the lock pay's validation takes too.
 */
export function createDrizzleShiftReportStore(
  db: Database,
  adminDb: Database,
  enqueuePayRecalculation: EnqueuePayRecalculation,
  readShiftSales: ShiftSalesReader,
): ShiftReportStore {
  /** In the creator of report `id`, as `userId`; `shift_report_not_found` when no such report exists. */
  async function inReportCreator<T>(
    id: ShiftReportId,
    userId: string,
    fn: (tx: Transaction, reader: Reader) => Promise<T>,
  ): Promise<T> {
    const creatorId = await creatorOfUnscoped(adminDb, shiftReports, id);
    if (creatorId === null) throw new ShiftReportNotFound();
    return withTenantMember(db, creatorId, userId, async (tx, scope) =>
      fn(tx, await readerInCreator(tx, userId, scope, creatorId)),
    );
  }

  /**
   * The reports with their check against the platform (ADR 0073), each against its shift among those given, and where
   * pay reads their account's amounts for their period, in `tx`: the reader's policies govern what the connectors read
   * for a screen. `rules` when the caller read them already.
   */
  async function withChecks(
    tx: Transaction,
    rows: readonly ReportRow[],
    shiftsById: ReadonlyMap<string, StoredShift>,
    now: Date,
    rules?: ReadonlyMap<string, readonly RatedRulesRow[]>,
  ): Promise<StoredShiftReport[]> {
    if (rows.length === 0) return [];
    const settings = await checkSettingsIn(tx);
    const sources =
      rules ??
      (await rulesByAccount(
        tx,
        rows.map((one) => one.platformAccountId),
      ));
    const checked: StoredShiftReport[] = [];
    for (const { reviewCheck, ...row } of rows) {
      const shift = shiftsById.get(row.shiftId);
      checked.push({
        ...row,
        check: await checkOf(tx, { ...row, reviewCheck }, shift, readShiftSales, settings, now),
        earningsSource: sourceIn(sources, row.platformAccountId, row.period),
      });
    }
    return checked;
  }

  /** One report, read again after a write, with its check against its shift. */
  async function reportAfterWrite(tx: Transaction, id: string, now: Date): Promise<StoredShiftReport> {
    const report = await readReport(tx, id);
    if (report === null) throw new ShiftReportNotFound();
    const shift = await shiftOf(tx, report.shiftId);
    const [checked] = await withChecks(tx, [report], new Map(shift === null ? [] : [[shift.id, shift]]), now);
    if (checked === undefined) throw new ShiftReportNotFound();
    return checked;
  }

  return {
    context: async (actor, shiftId, now) => {
      const creatorId = await creatorOfUnscoped(adminDb, shifts, shiftId);
      if (creatorId === null) throw new ShiftNotFound();
      return withTenantMember(db, creatorId, actor, async (tx, scope) => {
        const reader = await readerInCreator(tx, actor, scope, creatorId);
        const shift = await shiftOf(tx, shiftId);
        if (shift === null || shift.cancelled) throw new ShiftNotFound();
        // A colleague asked in a swap reads the shift offered, never its report. A manager off her list is told
        // nothing exists, as for a feedback there.
        if (!isAgency(reader) && shift.memberId !== reader.memberId) {
          throw scope === 'agency' ? new ShiftNotFound() : new ShiftReportForbidden();
        }
        const [account] = await tx
          .select(accountColumns)
          .from(platformAccounts)
          .where(eq(platformAccounts.id, shift.platformAccountId));
        if (account === undefined) throw new PlatformAccountNotFound();
        const reports = await reportsOfShift(tx, shiftId);
        // The report keeps the period it was made in; before it, the shift's in the agency's zone now.
        const period =
          reports.find((one) => one.correctsId === null)?.period ??
          shiftPeriod(shift.startsAt, await agencyTimeZone(tx));
        const rules = await rulesOf(tx, shift.platformAccountId);
        const inForce = payRulesFor(rules, period);
        // The estimate takes the VAT pay will take (L01-16): the platform's read on the fortnight, else the rules'.
        const read =
          inForce === null
            ? null
            : (await platformVatRead(tx, shift.platformAccountId, inForce.currency, period)).vatBps;
        return {
          shift,
          account: StoredAccountSchema.parse(account),
          period,
          rules: inForce === null || read === null ? inForce : { ...inForce, vatBps: read },
          reports: await withChecks(
            tx,
            reports,
            new Map([[shift.id, shift]]),
            now,
            new Map([[shift.platformAccountId, rules]]),
          ),
          reader,
        };
      });
    },

    create: async (actor, report, now) => {
      const creatorId = await creatorOfUnscoped(adminDb, shifts, report.shiftId);
      if (creatorId === null) throw new ShiftNotFound();
      return withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
        const reader = await readerInCreator(tx, actor.userId, scope, creatorId);
        /** The same report sent again is given back; the same id with other values is refused. */
        const replay = async (): Promise<{
          report: StoredShiftReport;
          created: false;
          reader: Reader;
        } | null> => {
          const [existing] = await tx
            .select({ ...reportColumns, createdBy: shiftReports.createdBy })
            .from(shiftReports)
            .where(eq(shiftReports.id, report.id));
          if (existing === undefined) return null;
          const same =
            existing.createdBy === actor.userId &&
            existing.shiftId === report.shiftId &&
            existing.correctsId === report.correctsId &&
            existing.amountMinor === report.amountMinor &&
            existing.currency === report.currency &&
            existing.comment === report.comment &&
            existing.incident === report.incident;
          if (!same) throw new ShiftReportConflict();
          return { report: await reportAfterWrite(tx, existing.id, now), created: false, reader };
        };
        const sent = await replay();
        if (sent !== null) return sent;

        const seen = await shiftOf(tx, report.shiftId);
        if (seen === null || seen.cancelled) throw new ShiftNotFound();
        const correcting = report.correctsId !== null;
        const { byAgency } = makerOf(seen.memberId, correcting, reader);
        assertReportValues(report);
        const corrected = report.correctsId === null ? null : await readReport(tx, report.correctsId);
        if (correcting && corrected?.shiftId !== seen.id) throw new ShiftReportNotFound();
        // A correction keeps the period of the report it corrects; a report takes its shift's, frozen now.
        const period = corrected?.period ?? shiftPeriod(seen.startsAt, await agencyTimeZone(tx));
        await lockMemberPeriod(tx, seen.memberId, period);

        // Under the lock, read again what was read before it: the same request sent twice at once (a double click, a
        // network retry) waited here behind its twin and is a replay; a shift given to another member meanwhile would
        // put this report under a lock that is not its member's.
        const twin = await replay();
        if (twin !== null) return twin;
        const shift = await shiftAsSeen(tx, seen);

        const shiftReportsNow = await reportsOfShift(tx, shift.id);
        if (corrected === null) {
          assertReportOpen(shift, now);
          const made = shiftReportsNow.find((one) => one.correctsId === null);
          if (made !== undefined) throw new ShiftReportExists(made.id);
        } else {
          const target = shiftReportsNow.find((one) => one.id === corrected.id) ?? corrected;
          if (target.correctsId !== null) {
            throw new ShiftReportInvalid(
              'Une correction corrige le rapport du shift, pas une autre correction',
            );
          }
          if (target.status !== 'validated') {
            throw new ShiftReportValidated(
              'Seul un rapport validé se corrige : change-le tant qu’il ne l’est pas',
            );
          }
          assertTotalHolds(shiftReportsNow, {
            id: report.id,
            status: 'submitted',
            amountMinor: report.amountMinor,
          });
        }
        assertDeclarable(await rulesOf(tx, shift.platformAccountId), period, report.currency);

        try {
          await tx.transaction((savepoint) =>
            savepoint.insert(shiftReports).values({
              ...report,
              creatorId: shift.creatorId,
              platformAccountId: shift.platformAccountId,
              memberId: shift.memberId,
              period,
              status: 'submitted',
              version: 1,
              byAgency,
              submittedBy: actor.userId,
              submittedAt: now,
              createdBy: actor.userId,
            }),
          );
        } catch (error) {
          const failure = pgErrorOf(error);
          // A swap gave the shift to another member after the read under the lock: the foreign key no longer holds.
          if (failure?.code === '23503' && failure.constraint === 'shift_reports_shift_fk') {
            throw new ShiftReportChanged(SHIFT_MOVED);
          }
          if (failure?.code !== '23505') throw error;
          if (failure.constraint === 'shift_reports_shift_unique') {
            const raced = (await reportsOfShift(tx, shift.id)).find((one) => one.correctsId === null);
            throw new ShiftReportExists(raced?.id ?? report.id);
          }
          // The same id is a report this account does not see, or was recorded in the meantime.
          throw new ShiftReportConflict();
        }
        // A cancellation or a move that held the shift's row (`for update`) made the insert wait on it, through its
        // foreign key: read the shift again now that it is written, and keep the report only on the shift it was made on.
        await shiftAsSeen(tx, shift);
        await audit(
          tx,
          actor,
          correcting ? 'shift_report.correct' : 'shift_report.create',
          { kind: 'shift_report', id: report.id },
          { period, byAgency },
        );
        // An incident tells the owner and the managers at once, as the mini feedback's (recette L08-A01).
        if (!correcting && report.incident !== null) {
          await enqueueIncidentNotice(tx, { kind: 'report', id: report.id }, shift.creatorId);
        }
        return { report: await reportAfterWrite(tx, report.id, now), created: true, reader };
      });
    },

    update: (actor, id, version, change, now) =>
      inReportCreator(id, actor.userId, async (tx, reader) => {
        const seen = await readReport(tx, id);
        if (seen === null) throw new ShiftReportNotFound();
        await lockMemberPeriod(tx, seen.memberId, seen.period);
        const report = await readReport(tx, id, 'for update');
        if (report === null) {
          // `for update` reads only what the policies let this reader update: say why from what they read.
          assertChanges(seen, version, reader);
          throw new ShiftReportChanged();
        }
        assertChanges(report, version, reader);
        if (change.explanation !== undefined && report.correctsId !== null) {
          throw new ShiftReportInvalid('Une explication accompagne le rapport, pas une correction');
        }
        const next = {
          amountMinor: change.amountMinor ?? report.amountMinor,
          comment: change.comment === undefined ? report.comment : change.comment,
          incident: change.incident === undefined ? report.incident : change.incident,
          explanation: change.explanation === undefined ? report.explanation : change.explanation,
        };
        assertReportValues({ correctsId: report.correctsId, ...next });
        const unchanged =
          next.amountMinor === report.amountMinor &&
          next.comment === report.comment &&
          next.incident === report.incident &&
          next.explanation === report.explanation;
        // A submitted report sent again as it is: nothing to write, the version stays.
        if (unchanged && report.status === 'submitted') {
          return { report: await reportAfterWrite(tx, id, now), reader };
        }
        assertDeclarable(await rulesOf(tx, report.platformAccountId), report.period, report.currency);
        if (report.correctsId !== null) {
          assertTotalHolds(await reportsOfShift(tx, report.shiftId), { ...report, ...next });
        }
        await tx
          .update(shiftReports)
          .set({
            ...next,
            status: 'submitted',
            version: report.version + 1,
            submittedBy: actor.userId,
            submittedAt: now,
            reviewedBy: null,
            reviewedAt: null,
            reviewNote: null,
            reviewKind: null,
            updatedAt: now,
          })
          .where(eq(shiftReports.id, id));
        // The explanation is the team's free text: never in the audit, as the comment (ADR 0073 § 5).
        await audit(
          tx,
          actor,
          report.status === 'rejected' ? 'shift_report.resubmit' : 'shift_report.update',
          { kind: 'shift_report', id },
          { version: report.version + 1 },
        );
        // An incident said or changed on the report tells the agency, as at its making (recette L08-A01).
        if (report.correctsId === null && next.incident !== null && next.incident !== report.incident) {
          await enqueueIncidentNotice(tx, { kind: 'report', id }, report.creatorId);
        }
        return { report: await reportAfterWrite(tx, id, now), reader };
      }),

    stepIncident: (actor, id, step, now) =>
      inReportCreator(id, actor.userId, async (tx, reader) => {
        const report = await readReport(tx, id);
        if (report?.correctsId !== null || report.incident === null) throw new ShiftReportNotFound();
        // A manager off the creator's list is told nothing exists (Sécurité, #992), as for a feedback.
        if (reader.scope === 'agency' && !(await onCreatorList(tx, actor.userId, report.creatorId))) {
          throw new ShiftReportNotFound();
        }
        if (report.memberId === reader.memberId || !isAgency(reader)) throw new ShiftIncidentForbidden();
        const already = step === 'resolved' ? report.incidentResolvedAt : report.incidentSeenAt;
        if (already === null) {
          await tx
            .insert(shiftReportIncidentSteps)
            .values({ shiftReportId: id, creatorId: report.creatorId, step, saidBy: actor.userId })
            .onConflictDoNothing();
          await audit(
            tx,
            actor,
            step === 'resolved' ? 'shift_incident.resolved' : 'shift_incident.seen',
            { kind: 'shift_report', id },
            { period: report.period },
          );
        }
        return { report: await reportAfterWrite(tx, id, now), reader };
      }),

    review: (actor, id, version, review, now) =>
      inReportCreator(id, actor.userId, async (tx, reader) => {
        const seen = await readReport(tx, id);
        if (seen === null) throw new ShiftReportNotFound();
        await lockMemberPeriod(tx, seen.memberId, seen.period);
        const report = await readReport(tx, id, 'for update');
        if (report === null) {
          assertReviews(seen, version, reader);
          throw new ShiftReportChanged();
        }
        assertReviews(report, version, reader);
        const rules = await rulesOf(tx, report.platformAccountId);
        // A report of a period whose pay reads the sales is neither validated nor sent back (ADR 0084 § 3).
        assertDecidable(rules, report.period);
        const validating = review.decision === 'validate';
        let kept: { check: StoredShiftReport['check']; threshold: ReportGapThreshold } | null = null;
        if (validating) {
          // Pay reads it from now on: the rules it was made under, and the shift's total with it, once more.
          assertDeclarable(rules, report.period, report.currency);
          assertTotalHolds(await reportsOfShift(tx, report.shiftId), report);
          // Against the platform (ADR 0073 § 5): a gap waits for its member, until they answer or the delay ends.
          const shift = await shiftOf(tx, report.shiftId);
          const settings = await checkSettingsIn(tx);
          const check = await checkOf(tx, report, shift ?? undefined, readShiftSales, settings, now);
          assertGapAnswered(check, report.explanation, now);
          kept = check === null ? null : { check, threshold: settings.threshold };
        }
        await tx
          .update(shiftReports)
          .set({
            status: validating ? 'validated' : 'rejected',
            version: report.version + 1,
            reviewedBy: actor.userId,
            reviewedAt: now,
            reviewNote: validating ? null : review.note,
            reviewKind: 'human',
            reviewCheck: kept,
            updatedAt: now,
          })
          .where(eq(shiftReports.id, id));
        // Pay counts it from now on: its period's drafts, or the team's first open period's (EQ-04, ADR 0032).
        if (validating) await enqueuePayRecalculation(tx, report.period);
        await audit(
          tx,
          actor,
          validating ? 'shift_report.validate' : 'shift_report.reject',
          { kind: 'shift_report', id },
          { version: report.version + 1 },
        );
        return { report: await reportAfterWrite(tx, id, now), reader };
      }),

    list: (actor, creatorIds, period, now) =>
      withMember(
        db,
        actor,
        async (tx, scope) => {
          const reader = await readerIn(tx, actor, scope);
          // Anyone else than the agency reads their own: a colleague's shift a swap shows is never a line here.
          if (!isAgency(reader) && reader.memberId === null) {
            return { reports: [], shifts: [], accounts: [], members: [], reader };
          }
          const span = period === null ? null : periodSpan(period, await agencyTimeZone(tx));
          const reports: StoredShiftReport[] = [];
          const shiftRows: StoredShift[] = [];
          const accounts: StoredAccount[] = [];
          for (const creatorId of creatorIds) {
            // A manager reads the whole of the creators of his list; elsewhere his own shifts, as any member.
            const whole =
              isAgency(reader) && (scope !== 'agency' || (await onCreatorList(tx, actor, creatorId)));
            const own = whole ? null : reader.memberId;
            if (!whole && own === null) continue;
            await enterCreator(tx, creatorId, creatorIds);
            const read = (
              await tx
                .select(reportColumns)
                .from(shiftReports)
                .where(
                  and(
                    period === null
                      ? inArray(shiftReports.status, ['submitted', 'rejected'])
                      : eq(shiftReports.period, period),
                    own === null ? undefined : eq(shiftReports.memberId, own),
                  ),
                )
            ).map(toReport);
            const rules = await rulesByAccount(
              tx,
              read.map((one) => one.platformAccountId),
            );
            // The open list is what the agency has to decide: a report without effect on pay is not (ADR 0084 § 3).
            const rows =
              period === null
                ? read.filter((one) => sourceIn(rules, one.platformAccountId, one.period) !== 'detected')
                : read;
            const named = [...new Set(rows.map((one) => one.shiftId))];
            const which = named.length === 0 ? [] : [inArray(shifts.id, named)];
            if (span !== null) {
              // The period's shifts that take a report already (`reportOpensAt`): started, and near their end or past.
              which.push(
                sql`(${shifts.cancelledAt} is null and ${shifts.startsAt} >= ${span.from} and ${shifts.startsAt} < ${span.to} and ${shifts.startsAt} <= ${now} and ${shifts.endsAt} <= ${addMinutes(now, SHIFT_REPORT_OPENS_BEFORE_END_MINUTES)})`,
              );
            }
            const found =
              which.length === 0
                ? []
                : await tx
                    .select(shiftColumns)
                    .from(shifts)
                    .where(
                      and(
                        sql`(${sql.join(which, sql` or `)})`,
                        own === null ? undefined : eq(shifts.memberId, own),
                      ),
                    );
            for (const shift of found) {
              if (!rules.has(shift.platformAccountId)) {
                rules.set(shift.platformAccountId, await rulesOf(tx, shift.platformAccountId));
              }
            }
            // A shift of a period whose pay reads the sales takes the mini feedback, never a report: no « Sans
            // rapport » line for it (ADR 0050 § 10, ADR 0084 § 3). One with a report keeps its line.
            const creatorShifts = found
              .map(toShift)
              .filter(
                (shift) =>
                  period === null ||
                  named.includes(shift.id) ||
                  sourceIn(rules, shift.platformAccountId, period) !== 'detected',
              );
            const accountIds = [...new Set(creatorShifts.map((one) => one.platformAccountId))];
            const creatorAccounts =
              accountIds.length === 0
                ? []
                : await tx
                    .select(accountColumns)
                    .from(platformAccounts)
                    .where(inArray(platformAccounts.id, accountIds));
            // In her tenant: the connectors read her register under the reader's policies.
            reports.push(
              ...(await withChecks(
                tx,
                rows,
                new Map(creatorShifts.map((shift) => [shift.id, shift])),
                now,
                rules,
              )),
            );
            shiftRows.push(...creatorShifts);
            accounts.push(...creatorAccounts.map((row) => StoredAccountSchema.parse(row)));
          }
          const memberIds = [
            ...new Set([...reports.map((one) => one.memberId), ...shiftRows.map((one) => one.memberId)]),
          ];
          const members =
            memberIds.length === 0
              ? []
              : await tx.select(memberColumns).from(teamMembers).where(inArray(teamMembers.id, memberIds));
          return {
            reports: reports.toSorted(byCreation),
            shifts: shiftRows.toSorted(
              (a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id),
            ),
            accounts,
            members: members.map(toMember),
            reader,
          };
        },
        SNAPSHOT_READ,
      ),

    reader: (actor) => withMember(db, actor, (tx, scope) => readerIn(tx, actor, scope)),

    checkCandidatesUnscoped: async (now) => {
      const due: { id: ShiftReportId; version: number }[] = [];
      let after: { readonly submittedAt: Date; readonly id: ShiftReportId } | null = null;
      for (;;) {
        const page = await withAdmin(adminDb, async (tx) => {
          const settings = await checkSettingsIn(tx);
          // The submitted reports whose window is over plus the quarter of an hour, on an account whose platform's
          // register was read to its end since: the others cannot be complete yet. The oldest first, after the page
          // before: a keyset on (submitted_at, id), the instant to the millisecond a JavaScript date carries back.
          const late = settings.marginMinutes + SHIFT_REPORT_CHECK_LATE_MINUTES;
          const sent = sql`date_trunc('milliseconds', ${shiftReports.submittedAt})`;
          const rows = await tx
            .select({ ...reportColumns, shift: shiftColumns })
            .from(shiftReports)
            .innerJoin(shifts, eq(shifts.id, shiftReports.shiftId))
            .innerJoin(platformAccounts, eq(platformAccounts.id, shiftReports.platformAccountId))
            .innerJoin(salesFeedCursors, eq(salesFeedCursors.platform, platformAccounts.platform))
            .where(
              and(
                eq(shiftReports.status, 'submitted'),
                sql`${shiftReports.correctsId} is null`,
                // Never a report without effect on pay (ADR 0084 § 3): nothing to validate there.
                sql`${reportSource} is distinct from 'detected'`,
                sql`${shifts.endsAt} + make_interval(mins => ${late}) <= ${now}`,
                sql`${salesFeedCursors.caughtUpAt} >= ${shifts.endsAt} + make_interval(mins => ${late})`,
                after === null
                  ? undefined
                  : sql`(${sent}, ${shiftReports.id}) > (${after.submittedAt}::timestamptz, ${after.id}::uuid)`,
              ),
            )
            .orderBy(sent, shiftReports.id)
            .limit(CHECK_PAGE);
          const found: { id: ShiftReportId; version: number }[] = [];
          let last: { submittedAt: Date; id: ShiftReportId } | null = null;
          for (const { shift, ...row } of rows) {
            const report = toReport(row);
            last = { submittedAt: report.submittedAt, id: report.id };
            const check = await checkOf(tx, report, toShift(shift), readShiftSales, settings, now);
            if (validatesByItself(check)) found.push({ id: report.id, version: report.version });
          }
          return { found, last, full: rows.length === CHECK_PAGE };
        });
        due.push(...page.found);
        if (!page.full || page.last === null) return due;
        after = page.last;
      }
    },

    autoValidateUnscoped: (id, version, now) =>
      withAdmin(adminDb, async (tx) => {
        const seen = await readReport(tx, id);
        if (seen?.status !== 'submitted' || seen.version !== version || seen.correctsId !== null)
          return false;
        await lockMemberPeriod(tx, seen.memberId, seen.period);
        // Under the lock, the version it was asked for, still submitted: never an amount it did not compare (§ 4).
        const report = await readReport(tx, id, 'for update');
        if (report?.status !== 'submitted' || report.version !== version) return false;
        const shift = await shiftOf(tx, report.shiftId);
        if (shift === null || shift.cancelled) return false;
        try {
          assertDeclarable(await rulesOf(tx, report.platformAccountId), report.period, report.currency);
          assertTotalHolds(await reportsOfShift(tx, report.shiftId), report);
        } catch (error) {
          // The account's rules changed under it: a person decides, as for any refusal of a validation.
          if (error instanceof DomainError) return false;
          throw error;
        }
        const settings = await checkSettingsIn(tx);
        const check = await checkOf(tx, report, shift, readShiftSales, settings, now);
        if (check === null || !validatesByItself(check)) return false;
        await tx
          .update(shiftReports)
          .set({
            status: 'validated',
            version: report.version + 1,
            reviewedBy: null,
            reviewedAt: now,
            reviewKind: 'automatic',
            reviewCheck: { check, threshold: settings.threshold },
            updatedAt: now,
          })
          .where(eq(shiftReports.id, id));
        await enqueuePayRecalculation(tx, report.period);
        // In the name of the automatic check, never a person (ADR 0073 § 4); amounts only, never a text.
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: null,
          action: 'shift_report.auto_validate',
          entity: 'shift_report',
          entityId: id,
          details: {
            version: report.version + 1,
            ...(check.state === 'complete' && { readMinor: check.readMinor, gapMinor: check.gapMinor }),
          },
          ip: null,
        });
        return true;
      }),

    reportGap: (actor) => withMember(db, actor, async (tx) => (await checkSettingsIn(tx)).threshold),

    saveReportGap: (actor, threshold) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        const values = {
          reportGapBps: threshold.bps,
          reportGapMinor: threshold.minor,
          updatedBy: actor.userId,
          updatedAt: new Date(),
        };
        // A first save keeps the module's defaults for the rest of the settings, as `saveSettings` does.
        await tx
          .insert(schedulingSettings)
          .values({
            id: 1,
            timeZone: DEFAULT_SCHEDULING_SETTINGS.timeZone,
            accessMarginMinutes: DEFAULT_SCHEDULING_SETTINGS.accessMarginMinutes,
            slotStartMinute: 0,
            slotLengthMinutes: 360,
            ...values,
          })
          .onConflictDoUpdate({ target: schedulingSettings.id, set: values });
        await audit(
          tx,
          actor,
          'scheduling_settings.report_gap',
          { kind: 'scheduling_settings', id: '1' },
          { ...threshold },
        );
        return (await checkSettingsIn(tx)).threshold;
      }),

    notTakenDelay: (actor) =>
      withMember(db, actor, async (tx) => {
        const [row] = await tx
          .select({ minutes: schedulingSettings.notTakenDelayMinutes })
          .from(schedulingSettings);
        return { minutes: row?.minutes ?? null };
      }),

    saveNotTakenDelay: (actor, delay) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        const values = {
          notTakenDelayMinutes: delay.minutes,
          updatedBy: actor.userId,
          updatedAt: new Date(),
        };
        // A first save keeps the module's defaults for the rest of the settings, as `saveSettings` does.
        await tx
          .insert(schedulingSettings)
          .values({
            id: 1,
            timeZone: DEFAULT_SCHEDULING_SETTINGS.timeZone,
            accessMarginMinutes: DEFAULT_SCHEDULING_SETTINGS.accessMarginMinutes,
            slotStartMinute: 0,
            slotLengthMinutes: 360,
            ...values,
          })
          .onConflictDoUpdate({ target: schedulingSettings.id, set: values });
        await audit(
          tx,
          actor,
          'scheduling_settings.not_taken_delay',
          { kind: 'scheduling_settings', id: '1' },
          { ...delay },
        );
        return delay;
      }),

    agentResumeDelay: (actor) =>
      withMember(db, actor, async (tx) => {
        const [row] = await tx
          .select({ minutes: schedulingSettings.agentResumeDelayMinutes })
          .from(schedulingSettings);
        return { minutes: row?.minutes ?? null };
      }),

    saveAgentResumeDelay: (actor, delay) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        const values = {
          agentResumeDelayMinutes: delay.minutes,
          updatedBy: actor.userId,
          updatedAt: new Date(),
        };
        // A first save keeps the module's defaults for the rest of the settings, as `saveSettings` does.
        await tx
          .insert(schedulingSettings)
          .values({
            id: 1,
            timeZone: DEFAULT_SCHEDULING_SETTINGS.timeZone,
            accessMarginMinutes: DEFAULT_SCHEDULING_SETTINGS.accessMarginMinutes,
            slotStartMinute: 0,
            slotLengthMinutes: 360,
            ...values,
          })
          .onConflictDoUpdate({ target: schedulingSettings.id, set: values });
        await audit(
          tx,
          actor,
          'scheduling_settings.agent_resume_delay',
          { kind: 'scheduling_settings', id: '1' },
          { ...delay },
        );
        return delay;
      }),

    sessionReminder: (actor) =>
      withMember(db, actor, async (tx) => ({ minute: (await sessionReminderClock(tx)).minute })),

    saveSessionReminder: (actor, reminder) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new OwnerOnly();
        const values = {
          sessionReminderMinute: reminder.minute,
          updatedBy: actor.userId,
          updatedAt: new Date(),
        };
        // A first save keeps the module's defaults for the rest of the settings, as `saveSettings` does.
        await tx
          .insert(schedulingSettings)
          .values({
            id: 1,
            timeZone: DEFAULT_SCHEDULING_SETTINGS.timeZone,
            accessMarginMinutes: DEFAULT_SCHEDULING_SETTINGS.accessMarginMinutes,
            slotStartMinute: 0,
            slotLengthMinutes: 360,
            ...values,
          })
          .onConflictDoUpdate({ target: schedulingSettings.id, set: values });
        await audit(
          tx,
          actor,
          'scheduling_settings.session_reminder',
          { kind: 'scheduling_settings', id: '1' },
          { ...reminder },
        );
        return reminder;
      }),
  };
}
