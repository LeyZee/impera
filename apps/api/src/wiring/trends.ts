import { JOB_PAYLOADS, asPersonaV2, type CreatorId, type PersonaLimits } from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import { defineTask } from '../jobs';
import type { ContentDropsModule } from '../modules/content-drops';
import type { CreatorTasksModule } from '../modules/creator-tasks';
import { createTrendsModule, type TrendsModule } from '../modules/trends';

import type { WiredPersona } from './persona';
import type { Routes, Shared, TasksNamed } from './shared';

export interface WiredTrends {
  readonly module: TrendsModule;
  /** The agenda announces her gesture, content drops her drop; the trend watch is the one that listens (VEI-01 d2, d3). */
  readonly tasks: TasksNamed<'creator_tasks.suggestion_decided' | 'content_drops.drop_received'>;
  readonly routes: readonly Routes[];
}

/**
 * The trend watch (VEI-01): its routes, the vision of a marked post's captures on the app's gateway; after the persona
 * (her limits, ADR 0056 § 1), her agenda (a validated idea's suggestion, lot d1) and her content requests (the shoot
 * she accepted, lot d2).
 */
export function wireTrends(
  shared: Shared,
  deps: {
    readonly gateway: Pick<LlmGateway, 'describeTrendCaptures'>;
    /** Her active persona with what she no longer does (`wirePersona`): no idea asks it of her. */
    readonly activePersona: WiredPersona['activePersona'];
    readonly agenda: CreatorTasksModule;
    readonly contentDrops: ContentDropsModule;
  },
): WiredTrends {
  const module = createTrendsModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    recentLogin: shared.recentLogin,
    gateway: deps.gateway,
    limitsOf: personaLimitsOf(deps.activePersona),
    agenda: deps.agenda,
    contentDrops: deps.contentDrops,
  });
  return {
    module,
    tasks: {
      'creator_tasks.suggestion_decided': defineTask(
        'creator_tasks.suggestion_decided',
        JOB_PAYLOADS['creator_tasks.suggestion_decided'],
        shared.logger,
        (payload) => module.jobs.followDecision(payload),
      ),
      'content_drops.drop_received': defineTask(
        'content_drops.drop_received',
        JOB_PAYLOADS['content_drops.drop_received'],
        shared.logger,
        (payload) => module.jobs.followDeposit(payload),
      ),
    },
    routes: [module.routes],
  };
}

/** Her active persona's limits, `null` without one: her strict rules, wherever the format keeps them (ADR 0079 § 4). */
export function personaLimitsOf(
  activePersona: WiredPersona['activePersona'],
): (creatorId: CreatorId) => Promise<PersonaLimits | null> {
  return async (creatorId) => {
    const active = await activePersona(creatorId);
    return active === null ? null : asPersonaV2(active.persona).agent.rules;
  };
}
