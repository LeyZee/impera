import { herSheetGroups, JOB_PAYLOADS, sheetLineOf, type CreatorId } from '@impera/contracts';

import { defineTask } from '../jobs';
import type { CreatorLimitsModule } from '../modules/creator-limits';
import type { CreatorMessagesModule } from '../modules/creator-messages';
import { createCreatorQuestionsModule, type CreatorQuestionsModule } from '../modules/creator-questions';
import type { CustomOrdersModule } from '../modules/custom-orders';
import type { NotificationsModule } from '../modules/notifications';
import { chatterSheetOf, type PersonaModule } from '../modules/persona';

import type { Routes, Shared, TasksNamed } from './shared';

/**
 * « Demander à la modèle » (ADR 0207): nothing is asked while she is away (`creator-limits`), and her phone and the
 * agency's are those of « Écrire à l'agence » (`creator-messages`). What her sheet says under a question is read again
 * here, from her active version and what she no longer does.
 */
export function wireCreatorQuestions(
  shared: Shared,
  deps: {
    readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
    readonly persona: PersonaModule;
    readonly creatorLimits: CreatorLimitsModule;
    readonly creatorMessages: CreatorMessagesModule;
    readonly customOrders: Pick<CustomOrdersModule, 'ticketsWaiting'>;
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
    sheetLines: async (creatorId, at) => {
      const [active, stops] = await Promise.all([
        deps.persona.versions.active(creatorId),
        deps.creatorLimits.reads.creatorNoLongerDoes(creatorId),
      ]);
      const sheet = active === null ? null : chatterSheetOf(active.persona, at.toISOString().slice(0, 10));
      return herSheetGroups(sheet, stops).flatMap(({ facts }) => facts.map(sheetLineOf));
    },
    // A ticket (ADR 0208) waits for the same moments of hers as a question.
    ticketsWaiting: deps.customOrders.ticketsWaiting,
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
