import { JOB_PAYLOADS, type CreatorId } from '@impera/contracts';

import { defineTask } from '../jobs';
import type { CreatorLimitsModule } from '../modules/creator-limits';
import type { CreatorMessagesModule } from '../modules/creator-messages';
import { createCreatorQuestionsModule, type CreatorQuestionsModule } from '../modules/creator-questions';
import type { NotificationsModule } from '../modules/notifications';

import type { Routes, Shared, TasksNamed } from './shared';

/**
 * « Demander à la modèle » (ADR 0207): nothing is asked while she is away (`creator-limits`), and her phone and the
 * agency's are those of « Écrire à l'agence » (`creator-messages`).
 */
export function wireCreatorQuestions(
  shared: Shared,
  deps: {
    readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
    readonly creatorLimits: CreatorLimitsModule;
    readonly creatorMessages: CreatorMessagesModule;
    readonly notify: NotificationsModule['notify'];
    readonly clock?: () => Date;
  },
): {
  readonly module: CreatorQuestionsModule;
  readonly routes: readonly Routes[];
  readonly tasks: TasksNamed<'creator_questions.tick'>;
} {
  const module = createCreatorQuestionsModule({
    db: shared.db,
    requireRole: shared.requireRole,
    allCreatorIds: deps.allCreatorIds,
    away: async (creatorId, at) => (await deps.creatorLimits.reads.creatorAbsence(creatorId, at)) !== null,
    phones: deps.creatorMessages.phones,
    notify: deps.notify,
    ...(deps.clock !== undefined && { clock: deps.clock }),
  });
  return {
    module,
    routes: [module.routes],
    tasks: {
      'creator_questions.tick': defineTask(
        'creator_questions.tick',
        JOB_PAYLOADS['creator_questions.tick'],
        shared.logger,
        async (_payload, context) => {
          // How many rang and how many drag, never which creator nor what is asked.
          context.logger.info(await module.tick(new Date()), 'creator-questions: moments checked');
        },
      ),
    },
  };
}
