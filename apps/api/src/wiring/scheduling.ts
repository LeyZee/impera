import { CreatorIdSchema, JOB_PAYLOADS, ShiftFeedbackIdSchema, ShiftReportIdSchema } from '@impera/contracts';

import { defineTask } from '../jobs';
import { salesFeedReadsForReports, salesFeedSwitchReads, salesFeedTotals } from '../modules/connectors';
import { conversationReadsForShifts } from '../modules/conversations';
import type { CreatorTasksModule } from '../modules/creator-tasks';
import type { NotificationsModule } from '../modules/notifications';
import { enqueuePayRecalculation, payReadsForPayRules } from '../modules/payroll';
import type { PersonaModule } from '../modules/persona';
import { createSchedulingModule, type SchedulingModule } from '../modules/scheduling';

import type { Routes, Shared, TasksOf } from './shared';

export interface WiredScheduling {
  readonly module: SchedulingModule;
  readonly tasks: TasksOf<'scheduling'>;
  readonly routes: readonly Routes[];
}

export function wireScheduling(
  shared: Shared,
  deps: {
    readonly persona: PersonaModule;
    readonly creatorTasks: CreatorTasksModule;
    readonly notifications: NotificationsModule;
    /** The person an extension link names, as a session reads him: the popup's « Prendre mon poste » (06/12). */
    readonly linkUser: Parameters<SchedulingModule['extensionRoutes']>[0];
  },
): WiredScheduling {
  const { db, adminDb, logger, requireRole } = shared;
  const module = createSchedulingModule({
    db,
    adminDb,
    creators: {
      // The archived ones too, said so (ADR 0071 § 2): the planning keeps her history and refuses her a new shift.
      list: async () => {
        const [all, open] = await Promise.all([
          deps.persona.creators.list('all'),
          deps.persona.creators.unarchived('all'),
        ]);
        const listed = new Set(open.map((creator) => creator.id));
        return all.map((creator) => ({ ...creator, archived: !listed.has(creator.id) }));
      },
    },
    // Pay owns `payroll.recalculate`: a validated report enqueues it through pay's own function (EQ-04).
    enqueuePayRecalculation,
    // The switch guard of the pay rules reads the sales feed's links and checks (ADR 0050 § 8, CRM-03).
    switchFactsOf: salesFeedSwitchReads.switchFactsOf,
    // The checked fortnight may be switched while pay has closed nothing from it on (ADR 0084 § 2).
    periodClosedFrom: payReadsForPayRules.closedFrom,
    // The agency percentages' check reads the register's totals, the one rule of CRM-04 (lot d3).
    salesTotalsOf: salesFeedTotals.totalsOf,
    // A declared report against what the platform read during its shift (ADR 0073), in the reports' transaction.
    shiftSalesOf: salesFeedReadsForReports.shiftSales,
    // The feedback's figures and its fans (ADR 0170 § 1), read by the conversations' own function in its transaction.
    shiftActivityOf: conversationReadsForShifts.activity,
    // A creator's calendar link shows her agenda (CR-05 lot c2, ADR 0042 § 4), read by her agenda's own module.
    creatorAgendaFeed: deps.creatorTasks.feedOf,
    // The reminders of the reports ring through the push notifications (ADR 0077), as her agenda's reminders do.
    notify: deps.notifications.notify,
  });
  return {
    module,
    tasks: {
      'scheduling.make_shifts': defineTask(
        'scheduling.make_shifts',
        JOB_PAYLOADS['scheduling.make_shifts'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            { made: await module.jobs.makeShifts(context.logger) },
            'scheduling: template shifts made',
          );
        },
      ),
      'scheduling.lapse_swaps': defineTask(
        'scheduling.lapse_swaps',
        JOB_PAYLOADS['scheduling.lapse_swaps'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            { lapsed: await module.jobs.lapseSwaps() },
            'scheduling: swap proposals lapsed',
          );
        },
      ),
      'scheduling.check_agency_shares': defineTask(
        'scheduling.check_agency_shares',
        JOB_PAYLOADS['scheduling.check_agency_shares'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            { published: await module.jobs.checkAgencyShares(`job:${context.jobId}`) },
            'scheduling: agency percentages checked against the register',
          );
        },
      ),
      'scheduling.check_uncovered': defineTask(
        'scheduling.check_uncovered',
        JOB_PAYLOADS['scheduling.check_uncovered'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            { published: await module.jobs.checkUncovered(`job:${context.jobId}`) },
            'scheduling: créneaux begun with nobody answering checked',
          );
        },
      ),
      'scheduling.check_not_taken': defineTask(
        'scheduling.check_not_taken',
        JOB_PAYLOADS['scheduling.check_not_taken'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            { published: await module.jobs.checkNotTaken(`job:${context.jobId}`) },
            'scheduling: shifts not taken checked',
          );
        },
      ),
      'scheduling.check_reports': defineTask(
        'scheduling.check_reports',
        JOB_PAYLOADS['scheduling.check_reports'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            await module.jobs.checkReports(),
            'scheduling: shift reports checked against the platform',
          );
        },
      ),
      'scheduling.remind_reports': defineTask(
        'scheduling.remind_reports',
        JOB_PAYLOADS['scheduling.remind_reports'],
        logger,
        async (_payload, context) => {
          if (module.jobs.remindReports === null) {
            context.logger.warn('scheduling: push is off, the reports are reminded by the agency only');
            return;
          }
          context.logger.info(await module.jobs.remindReports(), 'scheduling: shift reports reminded');
        },
      ),
      'scheduling.notify_incident': defineTask(
        'scheduling.notify_incident',
        JOB_PAYLOADS['scheduling.notify_incident'],
        logger,
        async (payload, context) => {
          if (module.jobs.notifyIncident === null) {
            context.logger.warn('scheduling: push is off, the incident waits in Équipe › Rapports');
            return;
          }
          const rang = await module.jobs.notifyIncident(
            'shiftReportId' in payload
              ? { kind: 'report', id: ShiftReportIdSchema.parse(payload.shiftReportId) }
              : { kind: 'feedback', id: ShiftFeedbackIdSchema.parse(payload.shiftFeedbackId) },
            CreatorIdSchema.parse(payload.creatorId),
          );
          context.logger.info({ rang }, 'scheduling: shift incident told to the agency');
        },
      ),
    },
    routes: [module.routes(requireRole, shared.recentLogin), module.extensionRoutes(deps.linkUser)],
  };
}
