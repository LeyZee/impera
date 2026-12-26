import { calendarDayAt, JOB_PAYLOADS, type CreatorId } from '@impera/contracts';
import { parseEncryptionKeys } from '@impera/db';

import { secretOrNull } from '../config';
import { defineTask } from '../jobs';
import { createCreatorSalesRange, salesFeedTimeZone } from '../modules/connectors';
import type { CreatorLimitsModule } from '../modules/creator-limits';
import { createNotificationsModule, type NotificationsModule } from '../modules/notifications';

import type { Routes, Shared, TasksOf } from './shared';

export interface WiredNotifications {
  readonly module: NotificationsModule;
  readonly tasks: TasksOf<'notifications'>;
  readonly routes: readonly Routes[];
}

/** Push notifications (CR-01): off, with a 503, while CREDENTIALS_ENCRYPTION_KEYS is unset. */
export function wireNotifications(
  shared: Shared,
  deps: {
    readonly agencyTimeZone: () => Promise<string>;
    readonly creatorLimits: CreatorLimitsModule;
    readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  },
): WiredNotifications {
  const keys = secretOrNull(shared.config.CREDENTIALS_ENCRYPTION_KEYS);
  const salesOf = createCreatorSalesRange(shared.db);
  const module = createNotificationsModule({
    db: shared.db,
    adminDb: shared.adminDb,
    encryptionKeys: keys === null ? null : parseEncryptionKeys(keys, 'CREDENTIALS_ENCRYPTION_KEYS'),
    webOrigin: shared.config.WEB_ORIGIN,
    requireRole: shared.requireRole,
    // The day her screen Gains counts, in the platform's zone.
    salesDay: async (userId, currency, at) => {
      const day = calendarDayAt(at, salesFeedTimeZone('reveal') ?? 'Europe/Paris');
      const { rows } = await salesOf(userId, { from: day, to: day });
      const hers = rows.filter((row) => row.currency === currency);
      return {
        day,
        sales: hers.reduce((sum, row) => sum + row.sales, 0),
        creatorMinor: hers.reduce((sum, row) => sum + row.creatorMinor, 0),
      };
    },
    agencyTimeZone: deps.agencyTimeZone,
    away: async (creatorId, at) => (await deps.creatorLimits.reads.creatorAbsence(creatorId, at)) !== null,
    momentAfter: deps.momentAfter,
  });
  return {
    module,
    tasks: {
      'notifications.recap': defineTask(
        'notifications.recap',
        JOB_PAYLOADS['notifications.recap'],
        shared.logger,
        async (payload, context) => {
          if (module.recap === null) {
            context.logger.warn('notifications: push is off, the held notifications stay in the app');
            return;
          }
          context.logger.info(
            { held: await module.recap(payload.userId, new Date()) },
            'notifications: recap',
          );
        },
      ),
      'notifications.creator_sale': defineTask(
        'notifications.creator_sale',
        JOB_PAYLOADS['notifications.creator_sale'],
        shared.logger,
        async (payload, context) => {
          if (module.creatorSale === null) {
            context.logger.warn('notifications: push is off, the sale is not told to her accounts');
            return;
          }
          const outcomes = await module.creatorSale(payload.eventId, new Date());
          context.logger.info({ accounts: outcomes.length, outcomes }, 'notifications: creator sale');
        },
      ),
      'notifications.creator_notices': defineTask(
        'notifications.creator_notices',
        JOB_PAYLOADS['notifications.creator_notices'],
        shared.logger,
        async (_payload, context) => {
          if (module.creatorNotices === null) {
            context.logger.warn('notifications: push is off, her requests and her week wait in the app');
            return;
          }
          const outcomes = await module.creatorNotices(new Date());
          if (outcomes.length > 0) context.logger.info({ outcomes }, 'notifications: creator notices');
        },
      ),
      'notifications.team_notices': defineTask(
        'notifications.team_notices',
        JOB_PAYLOADS['notifications.team_notices'],
        shared.logger,
        async (_payload, context) => {
          if (module.teamNotices === null) {
            context.logger.warn('notifications: push is off, what the team did waits in the app');
            return;
          }
          const outcomes = await module.teamNotices(new Date());
          if (outcomes.length > 0) context.logger.info({ outcomes }, 'notifications: team notices');
        },
      ),
    },
    routes: [module.routes],
  };
}
