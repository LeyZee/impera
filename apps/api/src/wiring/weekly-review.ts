import { JOB_PAYLOADS, type CreatorId } from '@impera/contracts';

import { defineTask } from '../jobs';
import type { ContentDropsModule } from '../modules/content-drops';
import type { CreatorWeekModule } from '../modules/creator-week';
import type { PayrollModule } from '../modules/payroll';
import type { SchedulingModule } from '../modules/scheduling';
import type { SupervisionModule } from '../modules/supervision';
import {
  createWeeklyReviewModule,
  type WeeklyReviewDeps,
  type WeeklyReviewModule,
} from '../modules/weekly-review';

import type { Shared, TasksOf } from './shared';

export interface WiredWeeklyReview {
  readonly module: WeeklyReviewModule;
  readonly tasks: TasksOf<'weekly_review'>;
}

/**
 * The owner's weekly review (ADR 0194 § 4, item 2): it reads the other modules through their `index.ts`, each read the
 * owner's alone, and freezes the week under an owner's member context. No service role.
 */
export function wireWeeklyReview(
  shared: Shared,
  deps: {
    readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
    readonly supervision: SupervisionModule;
    readonly scheduling: SchedulingModule;
    readonly payroll: PayrollModule;
    readonly creatorWeek: CreatorWeekModule;
    readonly contentDrops: ContentDropsModule;
    readonly agencyTimeZone: () => Promise<string>;
    /** Every owner told « Ta semaine est prête » (`alerts.createOwnersNotify`); `null` while push is off. */
    readonly announce: WeeklyReviewDeps['announce'];
  },
): WiredWeeklyReview {
  const supervision = deps.supervision.reads;
  const module = createWeeklyReviewModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    agencyTimeZone: deps.agencyTimeZone,
    announce: deps.announce,
    sources: {
      creatorIds: deps.allCreatorIds,
      sales: (reader, monday) => supervision.weekSales(reader, monday),
      objective: (reader, monday) => supervision.weekObjective(reader, monday),
      buyers: (reader, monday, bounds) => supervision.weekBuyers(reader, monday, bounds),
      lyah: (userId, window) => supervision.lyahRange(userId, window),
      shifts: (userId, range) => deps.scheduling.reads.weekShifts(userId, range),
      commissions: (userId, week) => deps.payroll.weekCommissions(userId, week),
      deliveries: (creatorId, userId, lastWeek, count, now) =>
        deps.creatorWeek.reads.deliveries(creatorId, userId, lastWeek, count, now),
      toFill: (userId, range) => deps.scheduling.reads.weekToFill(userId, range),
      stock: (creatorId, reader) => deps.contentDrops.reads.stockCategories(creatorId, reader),
      scriptsExhausted: (userId) => supervision.scriptsExhausted(userId),
    },
  });
  return {
    module,
    tasks: {
      'weekly_review.compute': defineTask(
        'weekly_review.compute',
        JOB_PAYLOADS['weekly_review.compute'],
        shared.logger,
        async (_payload, context) => {
          const run = await module.jobs.compute(new Date(), (part, error) => {
            context.logger.warn(
              { part, err: error },
              'weekly-review: a part of the review could not be read',
            );
          });
          context.logger.info({ run }, 'weekly-review: run');
        },
      ),
    },
  };
}
