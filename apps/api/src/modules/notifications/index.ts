/** Public entry point of the `notifications` module (CR-01, ADR 0042 § 7). Other modules import this file only. */
import { setTimeout as sleep } from 'node:timers/promises';

import type { CreatorId, NotificationOutcome, NotificationRequest } from '@impera/contracts';
import type { Database, EncryptionKey } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { notifyCreatorMoment, type CreatorMoment } from './application/creator-moment';
import { notifyCreatorNotices } from './application/creator-notices';
import { notifyCreatorSale, type CreatorSaleDeps } from './application/creator-sale';
import { notify, recap, type NotifyDeps } from './application/notify';
import { notifyTeamNotices } from './application/team-notices';
import { createChoicesStore } from './infra/db/choices';
import { createCreatorNoticeSource } from './infra/db/creator-notices';
import { creatorOfAccount } from './infra/db/creator-of';
import { createCreatorSaleSource } from './infra/db/creator-sales';
import { createDeliveryRegistry, createInboxReader } from './infra/db/deliveries';
import { createPreferencesStore, createServerKeyStore, createSubscriptionStore } from './infra/db/stores';
import { createTeamNoticeSource } from './infra/db/team-notices';
import { createNotificationRoutes, type RequireRole } from './infra/http/routes';
import { createPushSender } from './infra/push-sender';

export interface NotificationsDeps {
  /** Application role: devices and settings under RLS, one account at a time. */
  readonly db: Database;
  /** Owner role: the server's key, and moving a device between accounts. */
  readonly adminDb: Database;
  /** CREDENTIALS_ENCRYPTION_KEYS; null leaves push off (503), as for an unconfigured development machine. */
  readonly encryptionKeys: readonly EncryptionKey[] | null;
  /** WEB_ORIGIN: how a push service reaches whoever sends (RFC 8292). */
  readonly webOrigin: string;
  readonly requireRole: RequireRole;
  /** Her sales of the day, read in her own account by the module that holds the register. */
  readonly salesDay: CreatorSaleDeps['salesDay'];
  /** The agency's time zone, where its owners read a day and an hour. */
  readonly agencyTimeZone: () => Promise<string>;
  /** The days a creator told she is away (`creator-limits`): only her appointments and what protects her ring. */
  readonly away: (creatorId: CreatorId, at: Date) => Promise<boolean>;
  /** Her first moment after `at`, as she chose it; null while she chose none (`creator-questions`). */
  readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  readonly fetch?: typeof fetch;
}

/** @public A fan's order told to her at once (`custom-orders`). */
export { creatorNoticeRequest } from './domain/creator-notices';

export interface NotificationsModule {
  readonly name: 'notifications';
  /** Mounted under `/v1` by the server: `/notifications/*`. */
  readonly routes: FastifyPluginAsyncZod;
  /**
   * Asks for a notification to an account: once per reason and object, under its quiet hours and its daily cap; null
   * when push is off. EQ-12, CR-04 and CR-13 call it from their jobs.
   */
  readonly notify: ((request: NotificationRequest, at: Date) => Promise<NotificationOutcome>) | null;
  /** The task of `notifications.recap`; null when push is off (the held ones then wait, nothing rings). */
  readonly recap: ((userId: string, at: Date) => Promise<number>) | null;
  /**
   * The task of `notifications.creator_sale` (CRM-04 lot d2): her own accounts told of a fresh sale, her part only;
   * null when push is off.
   */
  readonly creatorSale: ((eventId: string, at: Date) => Promise<readonly NotificationOutcome[]>) | null;
  /**
   * The task of `notifications.creator_notices` (trou 9 du 21/11): her own accounts told of what cannot wait for her
   * moment (an order paid, an answer wanted before it, an appointment cancelled or coming); null when push is off.
   */
  readonly creatorNotices: ((at: Date) => Promise<readonly NotificationOutcome[]>) | null;
  /** « Ton moment »: all that waits on her in one notification, at the hour she chose; null when push is off. */
  readonly creatorMoment:
    ((moment: CreatorMoment, at: Date) => Promise<readonly NotificationOutcome[]>) | null;
  /**
   * The task of `notifications.team_notices` (EQ-12, audit du 24/12/2026): the owners, the managers and the members
   * told of what waits on them or changed for them; null when push is off.
   */
  readonly teamNotices: ((at: Date) => Promise<readonly NotificationOutcome[]>) | null;
}

export function createNotificationsModule(deps: NotificationsDeps): NotificationsModule {
  const choices = createChoicesStore(deps.db);
  const devices: NotifyDeps | null =
    deps.encryptionKeys === null
      ? null
      : {
          keys: createServerKeyStore(deps.adminDb, deps.encryptionKeys),
          subscriptions: createSubscriptionStore(deps.db, deps.adminDb),
          preferences: createPreferencesStore(deps.db),
          sender: createPushSender(deps.webOrigin, deps.fetch),
          sleep: (ms) => sleep(ms),
          registry: createDeliveryRegistry(deps.db),
          choices,
          away: async (userId, at) => {
            const creatorId = await creatorOfAccount(deps.db, userId);
            return creatorId !== null && (await deps.away(creatorId, at));
          },
        };
  const sales = createCreatorSaleSource(deps.adminDb);
  const notices = createCreatorNoticeSource(deps.adminDb);
  const teamNotices = createTeamNoticeSource(deps.adminDb, deps.agencyTimeZone);
  return {
    name: 'notifications',
    routes: createNotificationRoutes(devices, deps.requireRole, createInboxReader(deps.db), choices),
    notify: devices === null ? null : (request, at) => notify(devices, request, at),
    recap: devices === null ? null : (userId, at) => recap(devices, userId, at),
    creatorSale:
      devices === null
        ? null
        : (eventId, at) =>
            notifyCreatorSale(
              {
                sales,
                choices,
                salesDay: deps.salesDay,
                notify: (request, when) => notify(devices, request, when),
              },
              eventId,
              at,
            ),
    creatorNotices:
      devices === null
        ? null
        : (at) =>
            notifyCreatorNotices(
              {
                notices,
                choices,
                momentAfter: deps.momentAfter,
                notify: (request, when) => notify(devices, request, when),
              },
              at,
            ),
    creatorMoment:
      devices === null
        ? null
        : (moment, at) =>
            notifyCreatorMoment(
              {
                notices,
                registry: devices.registry,
                notify: (request, when) => notify(devices, request, when),
              },
              moment,
              at,
            ),
    teamNotices:
      devices === null
        ? null
        : (at) =>
            notifyTeamNotices(
              { notices: teamNotices, notify: (request, when) => notify(devices, request, when) },
              at,
            ),
  };
}
