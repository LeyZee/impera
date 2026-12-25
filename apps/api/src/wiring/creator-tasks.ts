import { CreatorIdSchema, JOB_PAYLOADS } from '@impera/contracts';

import { defineTask } from '../jobs';
import {
  createCreatorTasksModule,
  type BookedCamsOf,
  type CreatorTasksModule,
} from '../modules/creator-tasks';
import type { NotificationsModule } from '../modules/notifications';
import { shootGuardFault } from '../modules/trends';

import type { WiredPersona } from './persona';
import type { Routes, Shared, TasksNamed } from './shared';
import { personaLimitsOf } from './trends';

export interface WiredCreatorTasks {
  readonly module: CreatorTasksModule;
  /** `creator_tasks.suggestion_decided` is the trend watch's to handle (`wiring/trends.ts`). */
  readonly tasks: TasksNamed<'creator_tasks.remind'>;
  readonly routes: readonly Routes[];
}

/**
 * Her agenda (CR-05): the time helpers come from `scheduling/pure.ts`; her reminders ring through the `notifications`
 * module's `notify` (lot b3); a shoot suggested by hand for a drop category reads the trend watch's guards with her
 * persona's limits (ADR 0082 § 3).
 */
export function wireCreatorTasks(
  shared: Shared,
  deps: {
    readonly notifications: NotificationsModule;
    /** Her active persona with what she no longer does (`wirePersona`): no shoot asks it of her. */
    readonly activePersona: WiredPersona['activePersona'];
    /** Her cams booked with fans (`custom-orders`), late bound: that module looks for room in her agenda. */
    readonly bookedCams: BookedCamsOf;
  },
): WiredCreatorTasks {
  const limitsOf = personaLimitsOf(deps.activePersona);
  const module = createCreatorTasksModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    // A shoot suggested by hand for a drop category reads the guards of an idea (ADR 0082 § 3).
    guardShoot: async (creatorId, shoot) =>
      shootGuardFault(shoot, await limitsOf(CreatorIdSchema.parse(creatorId))),
    notify: deps.notifications.notify,
    bookedCams: deps.bookedCams,
  });
  return {
    module,
    tasks: {
      'creator_tasks.remind': defineTask(
        'creator_tasks.remind',
        JOB_PAYLOADS['creator_tasks.remind'],
        shared.logger,
        async (payload, context) => {
          if (module.remind === null) {
            context.logger.warn('creator-tasks: push is off, her reminder stays in her agenda');
            return;
          }
          const outcomes = await module.remind(payload, new Date());
          context.logger.info({ accounts: outcomes.length, outcomes }, 'creator-tasks: reminder');
        },
      ),
    },
    routes: [module.routes],
  };
}
