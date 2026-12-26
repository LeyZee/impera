import { JOB_PAYLOADS } from '@impera/contracts';
import { parseEncryptionKeys, withAdmin } from '@impera/db';

import { keySendsOf, linkServiceOriginOf, mediaBucket, secretOrNull } from '../config';
import { createConnectionStatePublisher } from '../connection-state';
import { defineTask } from '../jobs';
import {
  createAvatarFetch,
  createLinkServiceReader,
  createConnectorsModule,
  createS3AvatarStore,
  revealApiConnectors,
  revealSalesFeed,
  type AvatarPorts,
  type ConnectorRegistry,
  type ConnectorsDeps,
  type ConnectorsModule,
  type InviteFromPlatform,
  type LinkServiceReader,
  type SalesFeedRegistry,
} from '../modules/connectors';
import { createFfmpegMediaTools, sniffMediaType } from '../modules/media';
import { enqueuePayRecalculationOfSales } from '../modules/payroll';
import { salesCheckReads } from '../modules/scheduling';
import { sandboxOf } from '../sandbox';

import type { Routes, Shared, TasksOf } from './shared';

export interface WiredConnectors {
  readonly module: ConnectorsModule;
  readonly tasks: TasksOf<'connector'>;
  readonly routes: readonly Routes[];
}

export function wireConnectors(
  shared: Shared,
  deps: {
    /** Called by the jobs only, once `conversations` exists (the two modules need each other's port). */
    readonly ingest: ConnectorsDeps['ingest'];
    /** `conversations`' step back from a conversation a person wrote in, late bound (ADR 0213 § 17). */
    readonly stepBack?: NonNullable<ConnectorsDeps['stepBack']>['run'];
    /** `fans`' keeping of each fan's seniority, read once by the poll (« fan repris », 03/12/2026). */
    readonly seniority?: ConnectorsDeps['seniority'];
    /** `fans`' copy of the team's note about each fan (ADR 0018, avenant du 25/12/2026). */
    readonly fanNotes?: ConnectorsDeps['fanNotes'];
    /** `conversations`' hand-off of a conversation Reveal no longer lets read (L09-07), late bound. */
    readonly handOffUnreadable?: ConnectorsDeps['handOffUnreadable'];
    /** `team`'s invitation from a link proposal (ADR 0076 § 3), late bound: `team` is wired after this module. */
    readonly invite: InviteFromPlatform;
    /** The person an extension link names (ADR 0066 § 7), late bound: `trends` holds the links and is wired later. */
    readonly linkUser: ConnectorsDeps['linkUser'];
    /**
     * One adapter per platform. Reveal's private API by default (P2-02), read with each account's captured session: an
     * account without one is never called. Tests hand a `FakeConnector` or FakeReveal over.
     */
    readonly registry?: ConnectorRegistry;
    /** Reveal's CRM API (ADR 0050) by default; FakeReveal's in the tests. */
    readonly salesFeeds?: SalesFeedRegistry;
    /** The redirect service over HTTPS by default; a reader in memory in the tests. Never called without an address. */
    readonly linkServiceReaderOf?: (key: string) => LinkServiceReader;
    /**
     * Each account whose vault sync the owner asked (fiche vault-sync), late bound: `scripts`, wired after this module,
     * queues the import of its native scripts behind it (ADR 0099 § 1 time 2).
     */
    readonly onVaultSyncAsked?: ConnectorsDeps['onVaultSyncAsked'];
    /** Each sync that went through (ADR 0113 § 5), late bound: `media`, wired after, queues the vault's description. */
    readonly onVaultSynced?: ConnectorsDeps['onVaultSynced'];
    /** Tests only: Instagram's answers. */
    readonly instagramFetch?: ConnectorsDeps['instagram']['fetch'];
    /** Tests only: X's answers. */
    readonly xFetch?: ConnectorsDeps['x']['fetch'];
    /** Her welcome's texts told to Impera, so the poll knows her second and third messages. */
    readonly welcomeTexts?: ConnectorsDeps['welcomeTexts'];
    /** Tests only: the connectors' clock. */
    readonly now?: () => Date;
    /** Tests only: the photo copy's fetch and store (CRM-07 a2b). */
    readonly avatars?: Pick<AvatarPorts, 'fetch' | 'store'>;
  },
): WiredConnectors {
  const { config, db, adminDb, logger, requireRole, recentLogin } = shared;
  const sessionKeys = secretOrNull(config.SESSION_ENCRYPTION_KEYS);
  const credentialKeys = secretOrNull(config.CREDENTIALS_ENCRYPTION_KEYS);
  const linkServiceOrigin =
    config.LINK_SERVICE_ORIGIN === undefined ? null : linkServiceOriginOf(config.LINK_SERVICE_ORIGIN);
  // Her photo, copied at her import (CRM-07 a2b): to the media bucket, re-encoded by ffmpeg as the drops are.
  const bucket = mediaBucket(config);
  const store = deps.avatars?.store ?? (bucket === null ? null : createS3AvatarStore(bucket));
  const media = createFfmpegMediaTools();
  const module = createConnectorsModule({
    db,
    adminDb,
    ingest: deps.ingest,
    ...(deps.stepBack !== undefined && { stepBack: { run: deps.stepBack, logger } }),
    ...(deps.seniority !== undefined && { seniority: deps.seniority }),
    ...(deps.fanNotes !== undefined && { fanNotes: deps.fanNotes }),
    ...(deps.handOffUnreadable !== undefined && { handOffUnreadable: deps.handOffUnreadable }),
    ...(deps.welcomeTexts !== undefined && { welcomeTexts: deps.welcomeTexts }),
    registry: deps.registry ?? {
      // Reads only: sends stay off until P2-03, and the write guard (`writes`) refuses them first anyway.
      reveal: revealApiConnectors({
        fetch,
        // The route's name, the status and the duration: never the token, a URL or a body (spec § 3).
        log: (platformAccountId, entry) => {
          logger.debug({ platformAccountId, ...entry }, 'reveal: call');
        },
      }),
    },
    sessionKeys: sessionKeys === null ? null : parseEncryptionKeys(sessionKeys, 'SESSION_ENCRYPTION_KEYS'),
    linkUser: deps.linkUser,
    keySends: keySendsOf(config),
    // The AI keys' encryption (ADR 0050 § 4): without it no sales feed key is kept, nothing is read.
    credentialKeys:
      credentialKeys === null ? null : parseEncryptionKeys(credentialKeys, 'CREDENTIALS_ENCRYPTION_KEYS'),
    // Nothing is called at Reveal until the owner pastes a key in Réglages.
    // In the recette sandbox (ADR 0075), the same adapter reads the fake world's CRM API.
    salesFeeds: deps.salesFeeds ?? { reveal: revealSalesFeed(fetch, sandboxOf(config)?.baseUrls.revealCrm) },
    // Deliveries come to the address the owner signs in at; over plain HTTP (development) no webhook is registered,
    // except in the recette sandbox (ADR 0075), where the fake world posts them to the API on this machine.
    ...(sandboxOf(config) === null
      ? { publicBaseUrl: config.AUTH_BASE_URL }
      : { publicBaseUrl: `http://127.0.0.1:${String(config.PORT)}`, loopbackWebhooks: true }),
    // The automatic sales check compares the accounts the pay rules put on the platform's net (CRM-04 b3).
    // Meta sends back to this fixed page of the dashboard, declared in the agency's Meta application.
    instagram: {
      redirectUri: new URL('/retour-instagram', config.WEB_ORIGIN).toString(),
      fetch: deps.instagramFetch ?? fetch,
    },
    // Likewise, declared in the agency's X application.
    x: {
      redirectUri: new URL('/retour-x', config.WEB_ORIGIN).toString(),
      fetch: deps.xFetch ?? fetch,
    },
    linkServiceReaderOf:
      linkServiceOrigin === null
        ? null
        : (deps.linkServiceReaderOf ??
          ((key) => createLinkServiceReader({ origin: linkServiceOrigin, key }))),
    detectedAccounts: (period) => withAdmin(adminDb, (tx) => salesCheckReads.detectedAccounts(tx, period)),
    // Reveal's register down or back (Telegram P3-12), told by the Telegram module.
    publishConnectionState: createConnectionStatePublisher(adminDb, deps.now),
    avatars:
      store === null
        ? null
        : {
            fetch: deps.avatars?.fetch ?? createAvatarFetch(),
            sniff: sniffMediaType,
            toJpeg: (image) => media.toJpeg(image),
            store,
          },
    ...(deps.now !== undefined && { clock: { now: deps.now } }),
    ...(deps.onVaultSyncAsked !== undefined && { onVaultSyncAsked: deps.onVaultSyncAsked }),
    ...(deps.onVaultSynced !== undefined && { onVaultSynced: deps.onVaultSynced }),
    // A sale or a refund read recomputes pay's open periods (recette L08-E02), through pay's own enqueue.
    onSalesRecorded: enqueuePayRecalculationOfSales,
  });
  return {
    module,
    tasks: {
      'connector.dispatch': defineTask(
        'connector.dispatch',
        JOB_PAYLOADS['connector.dispatch'],
        logger,
        (_payload, context) => module.jobs.dispatch(context.logger),
      ),
      'connector.poll': defineTask(
        'connector.poll',
        JOB_PAYLOADS['connector.poll'],
        logger,
        (payload, context) => module.jobs.poll(payload, context.logger),
      ),
      'connector.reconcile': defineTask(
        'connector.reconcile',
        JOB_PAYLOADS['connector.reconcile'],
        logger,
        (payload, context) => module.jobs.reconcile(payload, context.logger),
      ),
      'connector.read_by_key': defineTask(
        'connector.read_by_key',
        JOB_PAYLOADS['connector.read_by_key'],
        logger,
        (payload, context) => module.jobs.readByKey(payload, context.logger),
      ),
      'connector.read_conversation': defineTask(
        'connector.read_conversation',
        JOB_PAYLOADS['connector.read_conversation'],
        logger,
        (payload, context) => module.jobs.readConversation(payload, context.logger),
      ),
      'connector.read_sales': defineTask(
        'connector.read_sales',
        JOB_PAYLOADS['connector.read_sales'],
        logger,
        (payload, context) =>
          module.jobs.readSales(context.logger, `job:${context.jobId}`, payload.woken === true),
      ),
      'connector.check_sales': defineTask(
        'connector.check_sales',
        JOB_PAYLOADS['connector.check_sales'],
        logger,
        (payload, context) => module.jobs.checkSales(payload, context.logger, `job:${context.jobId}`),
      ),
      'connector.read_daily_stats': defineTask(
        'connector.read_daily_stats',
        JOB_PAYLOADS['connector.read_daily_stats'],
        logger,
        (_payload, context) => module.jobs.readDailyStats(context.logger, `job:${context.jobId}`),
      ),
      'connector.read_link_hours': defineTask(
        'connector.read_link_hours',
        JOB_PAYLOADS['connector.read_link_hours'],
        logger,
        (_payload, context) => module.jobs.readLinkHours(context.logger),
      ),
      'connector.read_fan_notes': defineTask(
        'connector.read_fan_notes',
        JOB_PAYLOADS['connector.read_fan_notes'],
        logger,
        (_payload, context) => module.jobs.readFanNotes(context.logger),
      ),
      'connector.read_key_rights': defineTask(
        'connector.read_key_rights',
        JOB_PAYLOADS['connector.read_key_rights'],
        logger,
        (_payload, context) => module.jobs.readKeyRights(context.logger),
      ),
      'connector.read_instagram': defineTask(
        'connector.read_instagram',
        JOB_PAYLOADS['connector.read_instagram'],
        logger,
        (_payload, context) => module.jobs.readInstagram(context.logger),
      ),
      'connector.copy_avatar': defineTask(
        'connector.copy_avatar',
        JOB_PAYLOADS['connector.copy_avatar'],
        logger,
        (payload, context) => module.jobs.copyAvatar(payload, context.logger),
      ),
      'connector.vault_sync': defineTask(
        'connector.vault_sync',
        JOB_PAYLOADS['connector.vault_sync'],
        logger,
        (payload, context) => module.jobs.vaultSync(payload, context.logger),
      ),
    },
    routes: [
      module.routes,
      module.salesFeedRoutes({ guard: requireRole('owner'), recentLogin }),
      module.linkServiceRoutes({ guard: requireRole('owner'), recentLogin }),
      module.xRoutes({ guard: requireRole('owner'), recentLogin }),
      module.instagramRoutes({
        ownerGuard: requireRole('owner'),
        creatorGuard: requireRole('creator'),
        callbackGuard: requireRole('owner', 'creator'),
        recentLogin,
      }),
      module.salesFeedTeamRoutes({
        guard: requireRole('owner', 'operator'),
        recentLogin,
        invite: deps.invite,
      }),
      module.chatterWorkRoutes(requireRole('owner', 'operator')),
      module.salesFeedDeliveryRoutes,
      module.avatarRoutes(requireRole('owner', 'operator', 'creator')),
      module.aiSessionRoutes(requireRole('owner')),
      module.creatorEarningsRoutes(requireRole('creator')),
      module.vaultRoutes({ teamGuard: requireRole('owner', 'operator'), ownerGuard: requireRole('owner') }),
    ],
  };
}
