import { ContentRequestIdSchema, JOB_PAYLOADS } from '@impera/contracts';
import { withAdmin, withCreatorAccount, withTenantMember } from '@impera/db';

import { defineTask } from '../jobs';
import {
  feedVideoCover,
  giftsInStockUnscoped,
  weekArrivals,
  weekStockUnscoped,
} from '../modules/content-drops';
import {
  dispoMinutesByWeekdayUnscoped,
  shootDaysOfWeekUnscoped,
  type CreatorTasksModule,
} from '../modules/creator-tasks';
import {
  adjustmentIn,
  createCreatorWeekModule,
  rhythmIn,
  type CreatorWeekModule,
  type WeekFactsReader,
} from '../modules/creator-week';
import { scriptCadenceDaysUnscoped } from '../modules/scripts';

import type { Routes, Shared, TasksOf } from './shared';

export interface WiredCreatorWeek {
  readonly module: CreatorWeekModule;
  readonly tasks: TasksOf<'creator_week'>;
  readonly routes: readonly Routes[];
}

/**
 * Her week (ADR 0140): computed from her drops' stock and scripts asked (`content-drops`), the cadence of her scripts
 * (`scripts`), her shooting days and dispos (`creator-tasks`), read by the job on the admin connection bounded to her;
 * what arrived of her delivery is read in her own account, in her request. Written in her agenda through its own door.
 */
export function wireCreatorWeek(
  shared: Shared,
  deps: { readonly creatorTasks: CreatorTasksModule },
): WiredCreatorWeek {
  const { adminDb } = shared;
  const facts: WeekFactsReader = {
    facts: (creatorId, dueBy, week) =>
      withAdmin(adminDb, async (tx) => {
        const read = await weekStockUnscoped(tx, creatorId, dueBy);
        return {
          stock: {
            sessions: read.stock.feed_shoot ?? 0,
            videos: read.stock.feed_video ?? 0,
            stories: read.stock.reveal_story ?? 0,
          },
          instagram: {
            posts: read.stock.instagram_post ?? 0,
            reels: read.stock.instagram_reel ?? 0,
            stories: read.stock.instagram_story ?? 0,
          },
          gifts: await giftsInStockUnscoped(tx, creatorId),
          lastScriptAt: read.lastScriptAt,
          rhythm: await rhythmIn(tx, creatorId),
          adjustment: await adjustmentIn(tx, creatorId, week),
          // One cadence of her scripts (recette L08-B03): Agenda › Demandes', the one that asks them.
          scriptCadenceDays: await scriptCadenceDaysUnscoped(tx, creatorId),
          scripts: read.scripts.map((script) => ({
            requestId: ContentRequestIdSchema.parse(script.requestId),
            name: script.name,
          })),
        };
      }),
    shootDaysOf: (creatorId, week) =>
      withAdmin(adminDb, (tx) => shootDaysOfWeekUnscoped(tx, creatorId, week)),
    dispoMinutes: (creatorId) => withAdmin(adminDb, (tx) => dispoMinutesByWeekdayUnscoped(tx, creatorId)),
    // Her request: her own account and her RLS, never the service role (Sécurité, 20/11).
    arrivals: (userId, window, requestIds) =>
      withCreatorAccount(shared.db, userId, (tx, creatorId) =>
        weekArrivals(tx, creatorId, window, requestIds),
      ),
    // Her team's « Où elle en est »: the reader's own account and the team's RLS, the scope checked by the week's read.
    teamArrivals: (creatorId, userId, window, requestIds) =>
      withTenantMember(shared.db, creatorId, userId, (tx) => weekArrivals(tx, creatorId, window, requestIds)),
    // Her video of the day (avenant du 27/11): read like her arrivals, in her account or her team's.
    videos: (userId, window, timeZone) =>
      withCreatorAccount(shared.db, userId, (tx, creatorId) =>
        feedVideoCover(tx, creatorId, window, timeZone),
      ),
    teamVideos: (creatorId, userId, window, timeZone) =>
      withTenantMember(shared.db, creatorId, userId, (tx) => feedVideoCover(tx, creatorId, window, timeZone)),
  };
  const module = createCreatorWeekModule({
    db: shared.db,
    adminDb,
    requireRole: shared.requireRole,
    agenda: deps.creatorTasks.week,
    accept: deps.creatorTasks.accept,
    facts,
  });
  return {
    module,
    tasks: {
      'creator_week.plan': defineTask(
        'creator_week.plan',
        JOB_PAYLOADS['creator_week.plan'],
        shared.logger,
        async (_payload, context) => {
          const run = await module.jobs.plan(new Date());
          if (run.failed.length > 0)
            context.logger.warn({ failed: run.failed }, 'creator-week: weeks that could not be computed');
          if (run.withoutRhythm.length > 0)
            context.logger.warn(
              { withoutRhythm: run.withoutRhythm },
              'creator-week: creators without a rhythm, nothing asked of them',
            );
          context.logger.info(run.outcomes, 'creator-week: weeks computed');
        },
      ),
    },
    routes: [module.routes],
  };
}
