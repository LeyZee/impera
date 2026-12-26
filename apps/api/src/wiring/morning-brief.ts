import { JOB_PAYLOADS } from '@impera/contracts';

import { defineTask } from '../jobs';
import { createCreatorSalesRange, salesFeedTimeZone, type ConnectorsModule } from '../modules/connectors';
import type { CreatorWeekModule } from '../modules/creator-week';
import {
  createMorningBriefModule,
  type MorningBriefDeps,
  type MorningBriefModule,
} from '../modules/morning-brief';
import type { SupervisionModule } from '../modules/supervision';

import type { Routes, Shared, TasksOf } from './shared';

/**
 * « Ton point du matin » (ADR 0202): the Dashboard's own reads through `supervision`, each the owner's alone, and the
 * state of the sales registers. « Ton matin »: each creator's own sales and her own day, in her own account. No service
 * role, no AI.
 */
export function wireMorningBrief(
  shared: Shared,
  deps: {
    readonly supervision: SupervisionModule;
    readonly salesFeeds: ConnectorsModule['salesFeedStates'];
    readonly announce: MorningBriefDeps['announce'];
    readonly creatorWeek: CreatorWeekModule;
    readonly notify: MorningBriefDeps['creator']['notify'];
    readonly clock?: () => Date;
  },
): {
  readonly module: MorningBriefModule;
  readonly routes: readonly Routes[];
  readonly tasks: TasksOf<'morning_brief'>;
} {
  const { reads } = deps.supervision;
  const module = createMorningBriefModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    timeZone: salesFeedTimeZone('reveal') ?? 'Europe/Paris',
    announce: deps.announce,
    sources: {
      feeds: deps.salesFeeds,
      // The owner reads every creator, whatever his own list holds (`readAgencyInsights`).
      // Fixed because the routes let the owner alone in: any other caller of this reading must check the role first.
      insights: (userId, asked) => reads.agencySpan({ userId, role: 'owner', creatorIds: [] }, asked),
      agent: (userId, window) => reads.lyahRange(userId, window),
    },
    creator: {
      sources: {
        sales: createCreatorSalesRange(shared.db),
        storyWaits: async (userId, now) => {
          const { lines } = await deps.creatorWeek.reads.herDay(userId, now);
          return lines.some((line) => line.item === 'reveal_story' && line.done < line.target);
        },
      },
      notify: deps.notify,
      onFailure: (error) => {
        shared.logger.error({ err: error }, 'morning-brief: a creator was not told');
      },
    },
    ...(deps.clock !== undefined && { clock: deps.clock }),
  });
  return {
    module,
    routes: [module.routes, module.creatorRoutes],
    tasks: {
      'morning_brief.announce': defineTask(
        'morning_brief.announce',
        JOB_PAYLOADS['morning_brief.announce'],
        shared.logger,
        async (_payload, context) => {
          const run = await module.jobs.announce(new Date());
          context.logger.info({ run }, 'morning-brief: run');
        },
      ),
      'morning_brief.announce_creators': defineTask(
        'morning_brief.announce_creators',
        JOB_PAYLOADS['morning_brief.announce_creators'],
        shared.logger,
        async (_payload, context) => {
          const run = await module.jobs.announceCreators(new Date());
          context.logger.info({ run }, 'morning-brief: creators');
        },
      ),
    },
  };
}
