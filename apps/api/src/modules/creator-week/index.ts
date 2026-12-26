/** Public entry point of the `creator-week` module (ADR 0140, her week). Other modules import this file only. */
import type { DeliveryRecord, HerDay } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { WeekAgendaStore } from '../creator-tasks';

import { deliveryRecords } from './application/deliveries';
import { herDay } from './application/her-day';
import { planWeeks, type PlanWeeksRun } from './application/plan-weeks';
import type { AcceptSuggestion, WeekFactsReader } from './domain/ports';
import { createDrizzleDayTickStore } from './infra/db/day-store';
import { createDrizzleWeekDraftStore } from './infra/db/draft-store';
import { createDrizzleRhythmStore, createDrizzleWeekAdjustmentStore } from './infra/db/rhythm-store';
import { createWeekRoutes, type RequireRole } from './infra/http/routes';

export type { WeekFactsReader } from './domain/ports';
/** Her rhythm in a transaction of the caller (audit du 03/12): her coffre and her week read the same one. */
export { adjustmentIn, rhythmIn } from './infra/db/rhythm-store';

export interface CreatorWeekModule {
  readonly name: 'creator-week';
  /** Mounted under `/v1`: the owner's `/creators/:creatorId/weeks/:week`, her `/creator-space/week`, its lines, her day; her rhythm under `/creators/:creatorId/rhythm`. */
  readonly routes: FastifyPluginAsyncZod;
  readonly jobs: {
    /** `creator_week.plan`, each hour: the week after computed as a draft for each creator whose Sunday 18 h passed. */
    plan(now: Date): Promise<PlanWeeksRun>;
  };
  readonly reads: {
    /** Her day today as she reads it, in her own account: what her morning says is left to do. */
    herDay(userId: string, now: Date): Promise<HerDay>;
    /**
     * Her delivery over her last `count` weeks up to `lastWeek`, oldest first (ADR 0194 § 2, item 8), read under
     * `userId` on her team's doors: anyone outside her team is refused. The owner-only reading is the caller's.
     */
    deliveries(
      creatorId: string,
      userId: string,
      lastWeek: string,
      count: number,
      now: Date,
    ): Promise<DeliveryRecord[]>;
  };
}

export interface CreatorWeekDeps {
  /** Application role: the owner's validation and her team's reads. */
  readonly db: Database;
  /** Owner role: the job's drafts. */
  readonly adminDb: Database;
  readonly requireRole: RequireRole;
  /** Her agenda's door (`creator-tasks`): the frames of her week, her lines, her acceptance. */
  readonly agenda: WeekAgendaStore;
  readonly accept: AcceptSuggestion;
  /** Her stock, her scripts asked, her shooting days and dispos, her delivery: plugged by the composition root. */
  readonly facts: WeekFactsReader;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createCreatorWeekModule(deps: CreatorWeekDeps): CreatorWeekModule {
  const drafts = createDrizzleWeekDraftStore(deps.db, deps.adminDb);
  const days = createDrizzleDayTickStore(deps.db);
  return {
    name: 'creator-week',
    routes: createWeekRoutes({
      drafts,
      days,
      rhythms: createDrizzleRhythmStore(deps.db),
      adjustments: createDrizzleWeekAdjustmentStore(deps.db),
      agenda: deps.agenda,
      accept: deps.accept,
      facts: deps.facts,
      requireRole: deps.requireRole,
      ...(deps.clock !== undefined && { clock: deps.clock }),
    }),
    jobs: { plan: (now) => planWeeks({ drafts, facts: deps.facts }, now) },
    reads: {
      herDay: (userId, now) => herDay({ days, facts: deps.facts }, userId, null, now),
      deliveries: (creatorId, userId, lastWeek, count, now) =>
        deliveryRecords({ agenda: deps.agenda, facts: deps.facts }, creatorId, userId, lastWeek, count, now),
    },
  };
}
