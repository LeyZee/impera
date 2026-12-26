import {
  ContentDropIdSchema,
  CustomOrderIdSchema,
  herLimitLines,
  herSheetGroups,
  JOB_PAYLOADS,
  type CreatorId,
} from '@impera/contracts';

import { defineTask } from '../jobs';
import { orderDropSentIn, type ContentDropsModule } from '../modules/content-drops';
import type { CreatorLimitsModule } from '../modules/creator-limits';
import type { CreatorMessagesModule } from '../modules/creator-messages';
import type { CreatorTasksModule } from '../modules/creator-tasks';
import { createCustomOrdersModule, type CustomOrdersModule } from '../modules/custom-orders';
import { creatorNoticeRequest, type NotificationsModule } from '../modules/notifications';
import { chatterSheetOf, type PersonaModule } from '../modules/persona';

import type { Routes, Shared, TasksNamed } from './shared';

/**
 * Her custom orders (ADR 0159): her grid of custom prices, the owner's alone, and the orders. A cam's slot is looked
 * for in her dispos cam (`creator-tasks`) outside her absence (`creator-limits`).
 */
export function wireCustomOrders(
  shared: Shared,
  deps: {
    readonly creatorTasks: CreatorTasksModule;
    readonly creatorLimits: CreatorLimitsModule;
    readonly persona: PersonaModule;
    readonly phones: CreatorMessagesModule['phones'];
    readonly notify: NotificationsModule['notify'];
    readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
    readonly clock?: () => Date;
    /** Late bound: her drops ask whether an order waits, the orders ask what she dropped for them. */
    readonly contentDrops: () => Pick<ContentDropsModule, 'orderAnswers'>;
  },
): {
  readonly module: CustomOrdersModule;
  readonly routes: readonly Routes[];
  readonly tasks: TasksNamed<'custom_orders.deposit' | 'custom_orders.unanswered'>;
} {
  const module = createCustomOrdersModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    camAgenda: {
      room: (creatorId, ask) => deps.creatorTasks.camRoom(creatorId, ask),
      absence: (creatorId, at) => deps.creatorLimits.reads.creatorAbsence(creatorId, at),
      openings: (creatorId, ask) => deps.creatorTasks.camOpenings(creatorId, ask),
    },
    limitsOf: async (creatorId, at) => {
      const [active, stops] = await Promise.all([
        deps.persona.versions.active(creatorId),
        deps.creatorLimits.reads.creatorNoLongerDoes(creatorId),
      ]);
      const sheet = active === null ? null : chatterSheetOf(active.persona, at.toISOString().slice(0, 10));
      return herLimitLines(herSheetGroups(sheet, stops));
    },
    momentAfter: deps.momentAfter,
    // A ticket under the key of her usual notice of an order, each answer under its own: never twice.
    ringHer: async (creatorId, { orderId, about }, at) => {
      const { notify } = deps;
      if (notify === null) return;
      const subject =
        'hour' in about
          ? ({ kind: 'cam_hour', orderId, startsAt: about.hour } as const)
          : about.answers === 0
            ? ({ kind: 'fan_order', orderId, answerBy: null, tonight: about.tonight } as const)
            : ({ kind: 'fan_order_info', orderId, ...about } as const);
      for (const { userId, timeZone } of await deps.phones.hers(creatorId))
        await notify({ userId, ...creatorNoticeRequest(subject, at, timeZone) }, at);
    },
    ...(deps.clock !== undefined && { clock: deps.clock }),
    drops: {
      answers: async (creatorId, orderIds) =>
        new Map(
          [...(await deps.contentDrops().orderAnswers(creatorId, orderIds))].map(
            ([orderId, { drop, redo }]) =>
              [
                CustomOrderIdSchema.parse(orderId),
                {
                  drop:
                    drop === null
                      ? null
                      : {
                          id: ContentDropIdSchema.parse(drop.id),
                          at: drop.at.toISOString(),
                          ready: drop.ready,
                        },
                  redo,
                },
              ] as const,
          ),
        ),
      sentIn: (tx, actor, orderId, now) => orderDropSentIn(tx, actor.userId, orderId, now),
    },
  });
  return {
    module,
    routes: [module.routes],
    tasks: {
      'custom_orders.deposit': defineTask(
        'custom_orders.deposit',
        JOB_PAYLOADS['custom_orders.deposit'],
        shared.logger,
        async (payload, context) => {
          const outcome = await module.deposit(payload, new Date());
          // The outcome by its name, the event, never an amount nor the fan (methods of the agency).
          context.logger.info({ outcome, event: payload.event }, 'custom-orders: tip read');
        },
      ),
      'custom_orders.unanswered': defineTask(
        'custom_orders.unanswered',
        JOB_PAYLOADS['custom_orders.unanswered'],
        shared.logger,
        async (_payload, context) => {
          // How many orders were told, never which fan nor what he asks.
          context.logger.info(
            { published: await module.checkUnanswered(new Date(), `job:${context.jobId}`) },
            'custom-orders: orders without her answer checked',
          );
        },
      ),
    },
  };
}
