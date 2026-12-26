import {
  CreatorIdSchema,
  PlatformAccountIdSchema,
  PlatformSchema,
  type AiSession,
  type CreatorId,
  type ConnectionService,
  type ConnectionSignal,
  type JobPayload,
  type SalesFeedStatus,
  type TeamPlatformRemoval,
} from '@impera/contracts';
import type { Database, EncryptionKey } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { OutboundSender } from '../conversations';

import { createReadChatterWork } from './application/chatter-work';
import { createConnectorReads, type ConnectorReads } from './application/connector-reads';
import { createDispatchJob } from './application/dispatch';
import { createFanMediaFiles, type FanMediaFiles } from './application/fan-media-files';
import { createReadFanNotesJob } from './application/fan-notes';
import { createInstagramConnection } from './application/instagram-connection';
import { createReadInstagramJob } from './application/instagram-reading';
import { createKeyAccess } from './application/key-access';
import { createKeyOffers } from './application/key-offers';
import { createKeySendCheck } from './application/key-send-check';
import { createReadLinkHoursJob } from './application/link-hours';
import { createLinkServiceSettings, type DetectedLinks } from './application/link-service';
import { createOutboundSender, type ConnectorWrites } from './application/outbound-sender';
import { createPollJob } from './application/poll';
import { createReadByKeyJob } from './application/read-by-key';
import {
  createAskConversationRead,
  createReadConversationJob,
  type ConversationReadAsk,
} from './application/read-conversation';
import { tellingSessionDeaths } from './application/read-health';
import { createReconcileJob } from './application/reconcile';
import { createReread } from './application/reread';
import { createConnectorResolver } from './application/resolver';
import { createSalesFeeds, type SalesFeedDeps } from './application/sales-feed';
import { createSendByKey } from './application/send-by-key';
import { createConnectorSessions, type ConnectorSessions } from './application/sessions';
import { createIngestSteppingBack, type StepBack } from './application/step-back';
import { createStoryPictures, type StoryPictures } from './application/story-pictures';
import {
  createAskVaultSync,
  createPlatformReads,
  createVaultPreview,
  createVaultReads,
  createVaultSyncJob,
  type PlatformReads,
  type VaultReads,
  type VaultSyncAsked,
} from './application/vault';
import { createVaultFiles, type VaultFiles } from './application/vault-files';
import { createWithdrawByKey } from './application/withdraw-by-key';
import { createXConnection } from './application/x-connection';
import type { FetchedAvatar } from './domain/avatar';
import type { AvatarPorts } from './domain/avatar';
import { connectionServiceOf } from './domain/connection-outage';
import type { KeyConversationReader, KeyLinkedAccount } from './domain/key-reading';
import type { LinkServiceReader } from './domain/link-service';
import type { PlatformScriptsWriter } from './domain/platform-scripts-writer';
import type {
  Clock,
  ConnectorRegistry,
  FanNoteStore,
  FanSeniorityStore,
  HandOffUnreadable,
  IngestMessage,
  JobLogger,
} from './domain/ports';
import { readServiceOf, type ReadHealth } from './domain/read-health';
import type { SalesFeedFactory, SalesFeedRegistry } from './domain/sales-feed';
import { createAvatarRecords } from './infra/avatar/avatar-records';
import { createAvatarFetch } from './infra/avatar/fetch-avatar';
import { createDrizzleAccountJobs, createDrizzleAccountStore } from './infra/db/account-store';
import { createDrizzleChatterWorkStore } from './infra/db/chatter-work-store';
import { createDrizzleConnectorReadsStore } from './infra/db/connector-reads-store';
import { createDrizzleDailyStatsStore } from './infra/db/daily-stats-store';
import { createInstagramAccountStore, resealInstagramSecrets } from './infra/db/instagram-accounts';
import { createKeyReadContext, createKeyReadStore } from './infra/db/key-read-store';
import { createDrizzleLinkHourStore } from './infra/db/link-hours-store';
import { createLinkServiceKeyStore, resealLinkServiceKey } from './infra/db/link-service-key';
import { createDrizzleMediaInsightStore } from './infra/db/media-insights-store';
import { createSalesFeedKeyStore, resealSalesFeedKeys, type ResealReport } from './infra/db/sales-feed-keys';
import {
  createSalesFeedJobs,
  createSalesFeedWebhookStore,
  resealSalesFeedWebhookSecrets,
} from './infra/db/sales-feed-webhooks';
import { createDrizzleSalesLedger, type OnSalesRecorded } from './infra/db/sales-ledger';
import { createSendJournal } from './infra/db/send-journal';
import { createKeySendsMark, createSendingKeyStore, resealSendingKeys } from './infra/db/sending-keys';
import { createDrizzleTeamImportStore, invitationChatterLinks } from './infra/db/team-import-store';
import { createDrizzleVaultStore } from './infra/db/vault-store';
import { createXAccountStore, resealXSecrets } from './infra/db/x-accounts';
import { aiSessionsOf, createAiSessionRoutes } from './infra/http/ai-session-routes';
import { createAvatarRoutes } from './infra/http/avatar-routes';
import { createChatterWorkRoutes } from './infra/http/chatter-work-routes';
import {
  createCreatorEarningsReader,
  createCreatorEarningsRoutes,
} from './infra/http/creator-earnings-routes';
import { createInstagramRoutes, type InstagramRoutesOptions } from './infra/http/instagram-routes';
import { createLinkServiceRoutes, type LinkServiceRoutesOptions } from './infra/http/link-service-routes';
import { createConnectorRoutes } from './infra/http/routes';
import { createSalesFeedDeliveryRoutes } from './infra/http/sales-feed-delivery-routes';
import { createSalesFeedRoutes, type SalesFeedRoutesOptions } from './infra/http/sales-feed-routes';
import {
  createSalesFeedTeamRoutes,
  type SalesFeedTeamRoutesOptions,
} from './infra/http/sales-feed-team-routes';
import { createVaultRoutes, type VaultRoutesOptions } from './infra/http/vault-routes';
import { createXRoutes, type XRoutesOptions } from './infra/http/x-routes';
import {
  createInstagramAuth,
  createInstagramReader,
  type InstagramFetch,
} from './infra/instagram/instagram-api';
import { fingerprintOf } from './infra/reveal/sends';
import { revealSessionShape } from './infra/reveal/session';
import { createRevealSalesFeed, isPlausibleRevealKey } from './infra/reveal-crm/adapter';
import type { SalesFeedFetch } from './infra/reveal-crm/client';
import { createRevealConversations } from './infra/reveal-crm/conversations';
import { readRevealDelivery } from './infra/reveal-crm/delivery';
import {
  lookAtRevealExportSales,
  type ExportSalesLook,
  type SaleToFind,
} from './infra/reveal-crm/export-sales';
import { lookAtRevealExport, type ExportLook } from './infra/reveal-crm/export-shape';
import { createRevealMessageReads, createRevealMessages } from './infra/reveal-crm/messages';
import { createKeyPace, type KeyCallUse } from './infra/reveal-crm/pace';
import { readRevealKeyRights } from './infra/reveal-crm/rights';
import { createRevealScripts } from './infra/reveal-crm/scripts';
import { createSessionVault } from './infra/session-vault';
import type { XFetch } from './infra/x/x-api';
import { createXAuth } from './infra/x/x-auth';

export type { AvatarPorts } from './domain/avatar';
export type { StoryPictures } from './application/story-pictures';
export { confinePinnedGets, createAvatarFetch } from './infra/avatar/fetch-avatar';
export { LinkServiceError, type LinkServiceReader } from './domain/link-service';
export { createLinkServiceReader } from './infra/link-service/rest-link-service';
export { createS3AvatarStore } from './infra/avatar/s3-avatar-store';
export type { ConnectorRegistry } from './domain/ports';
export type { SalesFeedRegistry } from './domain/sales-feed';
export type { InviteFromPlatform } from './infra/http/sales-feed-team-routes';
export type { SalesFeedFetch } from './infra/reveal-crm/client';
/** Creating our scripts at a platform with the agency key (ADR 0161 § 9), and the search after a lost answer. */
export { findCreatedScripts } from './domain/platform-scripts-writer';
export type { SalesFeedFailure } from './domain/sales-feed';
/** @public A creator's own sales, read from her view inside `withCreatorAccount` (CRM-04 lot d): her Ventes screen's. */
export { creatorSalesReads } from './infra/db/creator-sales-reads';
/** @public What pay reads of the sales feed, in its transaction (ADR 0050 §§ 5, 7, 8; CRM-03): Équipe's recalculation. */
export { salesFeedReadsForPay } from './infra/db/pay-reads';
/** @public The lines pay reads, their author and the range of a read (CRM-03). */
export type { PaySaleAuthor, PaySaleLine, PaySalesOfKeys, PaySalesRange } from './infra/db/pay-reads';
/** @public What the team's pay rules read before an account switches to the platform's net (ADR 0050 § 8, CRM-03). */
export { salesFeedSwitchReads } from './infra/db/switch-reads';
/** @public What a declared report is compared with (ADR 0073 § 2), in the caller's transaction. */
export { salesFeedReadsForReports } from './infra/db/report-reads';
/** @public The query of `salesFeedReadsForReports.shiftSales`, and what it answers. */
export type { ShiftSales, ShiftSalesQuery } from './infra/db/report-reads';
/** @public The sales totals of CRM-04, in the caller's transaction: the Dashboard's and the evening digest's one sum. */
export { salesFeedTotals } from './infra/db/totals-reads';
export { salesFeedTimeZone } from './domain/sale-days';
export { createCreatorSalesRange } from './infra/db/creator-sales-range';
/**
 * The daily photo of a creator's statistics (ADR 0081 § 4, § 5), read in the caller's `withTenantMember`: the owner,
 * or an active manager when she is on his list. Counters only, never an amount.
 */
export {
  chatterStatsOf,
  dailyStatsOf,
  type ChatterStatsDay,
  type DailyStatsDay,
} from './infra/db/daily-stats-store';
/** Her tracking links, read and placed by the owner alone in the caller's `withTenantMember` (ADR 0177 § 6, 0206). */
export { trackingLinkReads } from './infra/db/tracking-link-reads';
/** What a platform gives for the fans she brings (ADR 0206 § 5). */
export { visibilityBonus, visibilityDays } from './domain/visibility';
/** @public Which totals a read gives (CRM-04). */
export type { SalesRefundsQuery, SalesTotalsQuery } from './infra/db/totals-reads';
export { FakeConnector } from './infra/fake/FakeConnector';
/** Reveal's private API, read with the « bot » member's captured session (P2-02): the registry's factory. */
export { revealApiConnectors } from './infra/reveal/connector';
export type { RevealFetch } from './infra/reveal/client';
export type { FileTransport } from './infra/download/vault-file';
export type { FanMediaFiles } from './application/fan-media-files';
export type { VaultFiles } from './application/vault-files';
/** @public The errors `platformReads` throws, for the adapter that reads through it (`reason` says why a read is refused). */
export { PlatformAccountNotFound, PlatformReadUnavailable } from './domain/errors';
/** @public Reveal's observed shapes, one copy: FakeReveal serves them (`__tests__/fake-reveal`). */
export {
  REVEAL_ENDPOINTS,
  RevealMediaTypeSchema,
  type RevealWireMedia,
  type RevealWireMessageItem,
} from './infra/reveal/wire';

function allReports(...reports: readonly ResealReport[]): ResealReport {
  return {
    total: reports.reduce((sum, report) => sum + report.total, 0),
    rewritten: reports.reduce((sum, report) => sum + report.rewritten, 0),
    unreadable: reports.flatMap((report) => report.unreadable),
  };
}

/**
 * `pnpm ops:reencrypt-credentials`: the sales feed keys, their webhooks' secrets, the key of the redirect service and
 * the secrets of Instagram and of X re-sealed with the newest CREDENTIALS_ENCRYPTION_KEYS.
 */
export async function resealSalesFeedCredentials(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<ResealReport> {
  return allReports(
    await resealSalesFeedKeys(adminDb, keys),
    await resealSendingKeys(adminDb, keys),
    await resealSalesFeedWebhookSecrets(adminDb, keys),
    await resealLinkServiceKey(adminDb, keys),
    await resealInstagramSecrets(adminDb, keys),
    await resealXSecrets(adminDb, keys),
  );
}

/**
 * `pnpm ops:check-keys`: how many sales feed keys, webhook secrets and the key of the redirect service the given
 * encryption keys open, read only, no call outside.
 */
export async function checkSalesFeedKeys(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<{ readonly total: number; readonly unreadable: readonly string[] }> {
  const report = allReports(
    await resealSalesFeedKeys(adminDb, keys, true),
    await resealSendingKeys(adminDb, keys, true),
    await resealSalesFeedWebhookSecrets(adminDb, keys, true),
    await resealLinkServiceKey(adminDb, keys, true),
    await resealInstagramSecrets(adminDb, keys, true),
    await resealXSecrets(adminDb, keys, true),
  );
  return { total: report.total, unreadable: report.unreadable };
}

/**
 * Reveal's sales feed (ADR 0050): its CRM API, at `baseUrl` (Reveal's own by default; FakeReveal in the tests). No
 * call is made until the owner pastes a key.
 */
export function revealSalesFeed(fetch: SalesFeedFetch, baseUrl?: string): SalesFeedFactory {
  const pace = createKeyPace(fetch);
  const options = (key: string, use: KeyCallUse) => ({
    key,
    fetch: pace(use),
    ...(baseUrl === undefined ? {} : { baseUrl }),
  });
  return {
    create: (key) => createRevealSalesFeed(options(key, 'background')),
    scripts: (key) => createRevealScripts(options(key, 'background')),
    conversations: (key, modelId, context, use) =>
      createRevealConversations({ ...options(key, use), modelId, context }),
    messages: (key) => createRevealMessages(options(key, 'reply')),
    messageReads: (key) => createRevealMessageReads(options(key, 'reply')),
    rights: (key) => readRevealKeyRights(options(key, 'background')),
    isPlausibleKey: isPlausibleRevealKey,
    readDelivery: readRevealDelivery,
  };
}

/**
 * The shape of Reveal's conversation export for each of these models, with the agency key saved in the CRM: names and
 * kinds of fields, never a value (`ops:reveal-export-shape`). `null` when no key opens.
 */
export async function readRevealExportShape(
  adminDb: Database,
  keys: readonly EncryptionKey[],
  modelIds: readonly string[],
  fetch: SalesFeedFetch,
  now: Date,
): Promise<ExportLook[] | null> {
  const key = (await createSalesFeedKeyStore(adminDb, keys).find('reveal'))?.key ?? null;
  if (key === null) return null;
  const looks: ExportLook[] = [];
  for (const modelId of modelIds) looks.push(await lookAtRevealExport({ key, modelId, fetch, now }));
  return looks;
}

/**
 * Whether the export ties these sales of the register to their message and their Mass DM, in counts only
 * (`ops:reveal-export-shape --sales`). `null` when no key opens.
 */
export async function readRevealExportSales(
  adminDb: Database,
  keys: readonly EncryptionKey[],
  modelId: string,
  sales: readonly SaleToFind[],
  fetch: SalesFeedFetch,
): Promise<ExportSalesLook | null> {
  const key = (await createSalesFeedKeyStore(adminDb, keys).find('reveal'))?.key ?? null;
  return key === null ? null : lookAtRevealExportSales({ key, modelId, sales, fetch });
}

type AccountScriptsWriter =
  | { readonly kind: 'ready'; readonly writer: PlatformScriptsWriter; readonly platformModelId: string }
  | { readonly kind: 'no_key' }
  | { readonly kind: 'not_linked' };

/** Public entry point of the `connectors` module (ADR 0002). Other modules import this file only. */
export interface ConnectorsModule {
  readonly name: 'connectors';
  /** Implements the `conversations` port; the composition root hands it over. */
  readonly outboundSender: OutboundSender;
  /** His conversation read again just before something leaves (ADR 0213 § 17). */
  readonly reread: ReturnType<typeof createReread>;
  /** Takes a message of hers back with the sending key; absent while sending with the key is off. */
  readonly withdraw?: ReturnType<typeof createWithdrawByKey>;
  /** The picture of the story his message answers (ADR 0213 § 20). */
  readonly storyPictures: StoryPictures;
  /**
   * The other writes of ADR 0018 (script step, client note, read mark, typing), behind the same write guard as the
   * sends (P2-03). No caller yet: the selling engine and the fan card will use them.
   */
  readonly writes: ConnectorWrites;
  readonly sessions: ConnectorSessions;
  /**
   * Our scripts at the platform of one account, with the agency's key (ADR 0161 § 9): the writer and the model her
   * account is there. `no_key`: none saved, or none that opens; `not_linked`: the key knows no model for this account.
   */
  scriptsWriterOf(platformAccountId: string): Promise<AccountScriptsWriter>;
  /** Mounted under `/v1` by the server. */
  readonly routes: FastifyPluginAsyncZod;
  /** Handlers of the module's jobs; the composition root registers them with Graphile Worker. */
  readonly jobs: {
    dispatch(logger: JobLogger): Promise<void>;
    poll(payload: JobPayload<'connector.poll'>, logger: JobLogger): Promise<void>;
    reconcile(payload: JobPayload<'connector.reconcile'>, logger: JobLogger): Promise<void>;
    /** Her fans' messages read with the agency key while the session is expired (ADR 0050). */
    readByKey(payload: JobPayload<'connector.read_by_key'>, logger: JobLogger): Promise<void>;
    /** One conversation the copilot opened and no poll read (recette du 16/11). */
    readConversation(payload: JobPayload<'connector.read_conversation'>, logger: JobLogger): Promise<void>;
    /** Every connected sales feed, from its cursor (ADR 0050 § 3); `woken` by a webhook delivery: now. */
    readSales(logger: JobLogger, correlationId: string, woken?: boolean): Promise<void>;
    /** The automatic check of the fortnight just over, or its second look a day later (CRM-04 b3). */
    checkSales(
      payload: JobPayload<'connector.check_sales'>,
      logger: JobLogger,
      correlationId: string,
    ): Promise<void>;
    /** Her photo copied from the platform to the media bucket, after her import (CRM-07 a2b). */
    copyAvatar(payload: JobPayload<'connector.copy_avatar'>, logger: JobLogger): Promise<void>;
    /** The platform's daily statistics of each linked account, kept as counters (ADR 0081 § 3). */
    readDailyStats(logger: JobLogger, correlationId: string): Promise<void>;
    /** Her Instagram numbers, each connected account in turn (ADR 0120 § 2). */
    readInstagram(logger: JobLogger): Promise<void>;
    /** The hours of every attached redirect link, one creator at a time (ADR 0120 § 3). */
    readLinkHours(logger: JobLogger): Promise<void>;
    /** The team's note about every fan, read with the agency key once a day (ADR 0018, avenant du 25/12/2026). */
    readFanNotes(logger: JobLogger): Promise<void>;
    /** What the agency's two keys may do, each read once a day (ADR 0213 § 23). */
    readKeyRights(logger: JobLogger): Promise<void>;
    /** Her vault's folders and media mirrored in the CRM, read only (ADR 0099, fiche vault-sync). */
    vaultSync(payload: JobPayload<'connector.vault_sync'>, logger: JobLogger): Promise<void>;
  };
  /**
   * `/v1/creators/:creatorId/vault` and its owner's « Synchroniser » (fiche vault-sync), behind the guards given here.
   * Nothing else starts a read of the platform's vault: no cron.
   */
  /**
   * The copilot panel found a conversation Impera never read (recette du 16/11): its read queued on the accounts of
   * these creators on that platform, at most once a minute per conversation. How many reads were queued.
   */
  readonly askConversationRead: (ask: ConversationReadAsk) => Promise<number>;
  readonly vaultRoutes: (options: Omit<VaultRoutesOptions, 'askSync' | 'preview'>) => FastifyPluginAsyncZod;
  /** Her vault as the last sync read it, as the person reading (the owner, an active manager of her list). */
  readonly vault: VaultReads;
  /**
   * Reads of the platform for another module's adapter (the import of the scripts by `scripts`): through the resolver,
   * each behind its `capabilities` flag, never a write.
   */
  readonly platformReads: PlatformReads;
  /**
   * Her bio on her platform profile as the poll last read it (ADR 0154), for the agent beside her persona; `null`:
   * none. Read from the base, never from the platform at draft time.
   */
  readonly profileBioOf: (creatorId: CreatorId) => Promise<string | null>;
  /**
   * One vault file read to a path of the caller's (ADR 0113), for `media.describe_vault`: through the resolver, behind
   * `mediaDownload`, never a write. What became of it, typed; the file is the caller's to remove.
   */
  readonly vaultFiles: VaultFiles;
  /**
   * One file a fan sent read to a path of the caller's (ADR 0199), for the agent's sight: through the resolver, behind
   * `mediaDownload`, never a write. What became of it, typed; the file is the caller's to remove.
   */
  readonly fanMediaFiles: FanMediaFiles;
  /** `/v1/creators/:creatorId/avatar`, behind the guard given here (owner, operator, creator). */
  readonly avatarRoutes: (guard: preValidationAsyncHookHandler) => FastifyPluginAsyncZod;
  /** `/v1/creator-space/earnings` (CR-04), behind the guard given here (creator): her part, read in her account. */
  readonly creatorEarningsRoutes: (guard: preValidationAsyncHookHandler) => FastifyPluginAsyncZod;
  /** `/v1/settings/ai-sessions` (audit métier 06/12), behind the guard given here (owner): each AI session's expiry. */
  readonly aiSessionRoutes: (guard: preValidationAsyncHookHandler) => FastifyPluginAsyncZod;
  /** The same sessions, read for « À toi » (ADR 0188, lot 2); the caller checks the reader is the owner. */
  readonly aiSessions: () => Promise<AiSession[]>;
  /**
   * Every link of the agency's account at the redirect service (ADR 0120 § 3), read now, for « Détecter ses liens »:
   * for the owner alone, never stored here.
   */
  readonly detectedLinks: () => Promise<DetectedLinks>;
  /** The connection of her Instagram account read only (ADR 0120 § 1), behind the guards given here. */
  readonly instagramRoutes: (options: InstagramRoutesOptions) => FastifyPluginAsyncZod;
  /** `/v1/settings/x`, behind the guards given here: the agency's X application and her account (ADR 0177 § 1). */
  readonly xRoutes: (options: XRoutesOptions) => FastifyPluginAsyncZod;
  /** `/v1/settings/link-service`, behind the guards given here: the agency's key of the redirect service. */
  readonly linkServiceRoutes: (options: LinkServiceRoutesOptions) => FastifyPluginAsyncZod;
  /** `/v1/settings/sales-feeds`, behind the guards given here. */
  readonly salesFeedRoutes: (options: SalesFeedRoutesOptions) => FastifyPluginAsyncZod;
  /**
   * `/v1/settings/sales-feeds/:platform/team` (ADR 0076), behind the guard given here (owner, operator): the base
   * keeps it to the owner and the active managers. Its invitation (§ 3) is `team`'s, given here too.
   */
  readonly chatterWorkRoutes: (guard: preValidationAsyncHookHandler) => FastifyPluginAsyncZod;
  readonly salesFeedTeamRoutes: (options: SalesFeedTeamRoutesOptions) => FastifyPluginAsyncZod;
  /** Every platform's feed as Réglages › Ventes shows it, never the key: the Dashboard names a stopped one (AGT-11). */
  readonly salesFeedStates: () => Promise<SalesFeedStatus[]>;
  /**
   * The link an invitation from the review poses (ADR 0076 § 3), for `team`'s port: run in the inviter's own
   * transaction, under the policies of migration 0135.
   */
  readonly invitationChatterLinks: typeof invitationChatterLinks;
  /**
   * The members still in the team whose platform account was removed or is absent from the list (ADR 0076 § 5), as
   * this viewer may see them: `team` shows the warning on the member's page. Read from the base, never the platform.
   */
  readonly teamRemovals: (userId: string) => Promise<TeamPlatformRemoval[]>;
  /**
   * The sales, the daily statistics and the imported team for another module's adapter (ADR 0026 § 1, ADR 0105 § 4:
   * the MCP), as the person reading, bounded by the creators named; never a share, never a call to the platform.
   */
  readonly reads: ConnectorReads;
  /** `/v1/webhooks/sales-feeds/:platform`: public, each delivery checked against its webhook's secret. */
  readonly salesFeedDeliveryRoutes: FastifyPluginAsyncZod;
}

export interface ConnectorsDeps {
  /** Application role (RLS). */
  readonly db: Database;
  /** Owner role: the dispatcher and the device route look across creators. */
  readonly adminDb: Database;
  /** `conversations.ingestMessage`. */
  readonly ingest: IngestMessage;
  /** A story's picture over HTTPS by default; a file in memory in the tests. */
  readonly storyImage?: (url: string) => Promise<FetchedAvatar>;
  /** `conversations.stepBack`: she leaves a conversation a person wrote in (ADR 0213 § 17); absent, she never does. */
  readonly stepBack?: { readonly run: StepBack; readonly logger: JobLogger };
  /** `fans`' keeping of each fan's seniority (« fan repris », 03/12/2026); absent, the poll never reads it. */
  readonly seniority?: FanSeniorityStore;
  /** `fans`' copy of the team's notes on the platform (ADR 0018, avenant du 25/12/2026); absent, never kept. */
  readonly fanNotes?: FanNoteStore;
  /** `conversations`' hand-off of a conversation Reveal no longer lets read (L09-07); absent, only the owners told. */
  readonly handOffUnreadable?: HandOffUnreadable;
  /** One factory per platform with an adapter; empty until Reveal's (phase 1). */
  readonly registry: ConnectorRegistry;
  /** `SESSION_ENCRYPTION_KEYS`; without them sessions can be neither stored nor read. */
  readonly sessionKeys: readonly EncryptionKey[] | null;
  /**
   * The person an extension link names (ADR 0066 § 7), late bound by the composition root to `trends`' link holder;
   * `null` for a link that names nobody. Only the owner's syncs a session.
   */
  readonly linkUser: (token: string) => Promise<{ readonly id: string; readonly role: string } | null>;
  /**
   * CREDENTIALS_ENCRYPTION_KEYS, the AI keys' (ADR 0050 § 4); without them no sales feed key can be kept and nothing is
   * read.
   */
  readonly credentialKeys: readonly EncryptionKey[] | null;
  /** One factory per platform with a sales feed: Reveal's CRM API. */
  readonly salesFeeds: SalesFeedRegistry;
  /**
   * The redirect service read with a key (ADR 0120 § 3), bound by the composition root to the address the deployment
   * gives; `null` or absent without one, and the link connector is off.
   */
  readonly linkServiceReaderOf?: ((key: string) => LinkServiceReader) | null;
  /** Instagram's API (ADR 0120 § 1): the hosts are the adapter's own; the tests give a fake `fetch`. */
  readonly instagram: { readonly redirectUri: string; readonly fetch: InstagramFetch };
  /** X's API (ADR 0177 § 1), likewise. */
  readonly x: { readonly redirectUri: string; readonly fetch: XFetch };
  /**
   * Impera's public HTTPS address (AUTH_BASE_URL), where a platform posts its deliveries; `null` (development over
   * HTTP) and no webhook can be registered: the minute's reading alone brings the sales.
   */
  readonly publicBaseUrl: string | null;
  /**
   * The recette sandbox (ADR 0075): `publicBaseUrl` is this machine over plain HTTP, where the fake world posts its
   * deliveries. Never set outside the sandbox, which the configuration refuses in production.
   */
  readonly loopbackWebhooks?: boolean;
  /**
   * The accounts paid on the platform's net over the whole of a fortnight (CRM-04 b3): the `scheduling` module's
   * `salesCheckReads`, read on the admin connection by the composition root. Never a write of the pay rules.
   */
  readonly detectedAccounts: SalesFeedDeps['detectedAccounts'];
  /**
   * `connection_state_changed` (Telegram P3-12), wired by the composition root: Reveal's register is the service
   * `reveal_crm`, the AI's read of its messages `reveal_read` (27/11/2026); the outbox keeps the transitions only.
   */
  readonly publishConnectionState?: (
    service: ConnectionService,
    signal: ConnectionSignal,
    correlationId: string,
  ) => Promise<unknown>;
  /**
   * `REVEAL_KEY_SENDS` on: her texts leave with the agency key while the session is dead, `perDay` at most by account;
   * `null` or absent, never.
   */
  readonly keySends?: { readonly perDay: number } | null;
  readonly clock?: Clock;
  readonly random?: () => number;
  /**
   * Her photo's copy at import (CRM-07 a2b), wired by the composition root: the platform's image fetched, sniffed and
   * re-encoded, kept in the media bucket. `null` without a bucket (`S3_*`): her initials stay. `creators.avatar_key`
   * is the module's own.
   */
  readonly avatars?: Omit<AvatarPorts, 'records'> | null;
  /**
   * Told of each `connector.vault_sync` the owner's « Synchroniser » queued, once per account, just after its enqueue
   * (fiche vault-sync; asked by `media`, wired by the composition root). Never a write of this module's tables.
   */
  readonly onVaultSyncAsked?: (input: VaultSyncAsked) => Promise<void>;
  /**
   * Told of each `connector.vault_sync` that went through, once its rows are written (ADR 0113 § 5; `media` queues the
   * description of the vault behind it, wired by the composition root). Never a write of this module's tables.
   */
  readonly onVaultSynced?: (input: VaultSyncAsked) => Promise<void>;
  /** Her welcome's texts told to Impera (`fan-arrival`), wired by the composition root; absent, none. */
  readonly welcomeTexts?: (creatorId: CreatorId) => Promise<readonly string[]>;
  /**
   * Told in the transaction that writes sale or refund lines to the register (recette L08-E02): pay computes its open
   * periods again (`payroll.recalculate_open`), wired by the composition root. Absent, only the hour's run does.
   */
  readonly onSalesRecorded?: OnSalesRecorded;
}

const systemClock: Clock = { now: () => new Date() };

export function createConnectorsModule(deps: ConnectorsDeps): ConnectorsModule {
  const clock = deps.clock ?? systemClock;
  const publish = deps.publishConnectionState;
  // The AI's read of the fans' messages, told to the owners when it stops and when it comes back (décision du 27/11).
  const readHealth: ReadHealth | undefined =
    publish === undefined
      ? undefined
      : async (platform, signal, correlationId) => {
          const service = readServiceOf(platform);
          if (service !== null) await publish(service, signal, correlationId);
        };
  const accounts = tellingSessionDeaths(createDrizzleAccountStore(deps.db, deps.adminDb), readHealth);
  const vault = deps.sessionKeys === null ? null : createSessionVault(deps.sessionKeys);
  const resolver = createConnectorResolver({
    accounts,
    vault,
    registry: deps.registry,
    sends: (account) => createSendJournal(deps.db, account),
    ...(deps.welcomeTexts === undefined ? {} : { welcomeTexts: deps.welcomeTexts }),
  });
  const ledger = createDrizzleSalesLedger(deps.db, deps.adminDb, deps.onSalesRecorded);
  const sessions = createConnectorSessions({
    accounts,
    vault,
    clock,
    shapes: { reveal: revealSessionShape },
    modelLinks: async (platform) =>
      new Map(
        [...(await ledger.modelLinks(platform))].map(([platformModelId, link]) => [
          platformModelId,
          PlatformAccountIdSchema.parse(link.platformAccountId),
        ]),
      ),
  });
  const keyReads = createKeyReadStore(deps.db);
  const { stepBack } = deps;
  const ingest =
    stepBack === undefined
      ? deps.ingest
      : createIngestSteppingBack({
          ingest: deps.ingest,
          store: keyReads,
          readerOf: (account) => keyReaderOf(account),
          stepBack: stepBack.run,
          logger: stepBack.logger,
        });
  const accountJobs = {
    accounts,
    resolver,
    ingest,
    clock,
    ...(deps.fanNotes === undefined ? {} : { fanNotes: deps.fanNotes }),
  };
  // Each fan's seniority read once by the poll (« fan repris »), kept by `fans`; without the port, never read.
  const polled = {
    ...accountJobs,
    ...(deps.seniority === undefined ? {} : { seniority: deps.seniority }),
    ...(deps.handOffUnreadable === undefined ? {} : { handOffUnreadable: deps.handOffUnreadable }),
  };
  const pollJobs = readHealth === undefined ? polled : { ...polled, readHealth };
  const avatars: AvatarPorts | null =
    deps.avatars == null ? null : { ...deps.avatars, records: createAvatarRecords(deps.adminDb) };
  const teamStore = createDrizzleTeamImportStore(deps.db);
  const salesFeedKeys =
    deps.credentialKeys === null ? null : createSalesFeedKeyStore(deps.adminDb, deps.credentialKeys);
  const access = createKeyAccess({
    registry: deps.salesFeeds,
    readingKeys: salesFeedKeys,
    sendingKeys:
      deps.credentialKeys === null ? null : createSendingKeyStore(deps.adminDb, deps.credentialKeys),
    ledger,
    markAccounts: createKeySendsMark(deps.adminDb),
    sends: deps.keySends != null,
    clock,
  });
  const salesFeeds = createSalesFeeds({
    access,
    keys: salesFeedKeys,
    ledger,
    team: teamStore,
    registry: deps.salesFeeds,
    clock,
    webhooks:
      deps.credentialKeys === null ? null : createSalesFeedWebhookStore(deps.adminDb, deps.credentialKeys),
    jobs: createSalesFeedJobs(deps.adminDb),
    webhookUrl: (platform) =>
      salesFeedWebhookUrl(deps.publicBaseUrl, platform, deps.loopbackWebhooks === true),
    detectedAccounts: deps.detectedAccounts,
    connectionState: async (platform, signal, correlationId) => {
      const service = connectionServiceOf(platform);
      if (service === null || deps.publishConnectionState === undefined) return;
      await deps.publishConnectionState(service, signal, correlationId);
    },
    avatars,
    dailyStats: createDrizzleDailyStatsStore(deps.db, deps.adminDb),
  });
  /** Her conversations through the agency key; `null` without a key, or where the key reads none. */
  const keyReaderFor = async (
    account: KeyLinkedAccount,
    use: 'reply' | 'background',
  ): Promise<KeyConversationReader | null> => {
    const conversations = deps.salesFeeds[account.platform]?.conversations;
    const key = (await salesFeedKeys?.find(account.platform))?.key ?? null;
    if (conversations === undefined || key === null) return null;
    return conversations(
      key,
      account.platformModelId,
      createKeyReadContext(deps.db, account, {
        sends: createSendJournal(deps.db, account),
        welcomeTexts: () => deps.welcomeTexts?.(account.creatorId) ?? Promise.resolve([]),
      }),
      use,
    );
  };
  /** For an answer to a fan. */
  const keyReaderOf = (account: KeyLinkedAccount) => keyReaderFor(account, 'reply');
  /** For what can wait a minute. */
  const keyReaderInBackground = (account: KeyLinkedAccount) => keyReaderFor(account, 'background');
  const sendByKey =
    deps.keySends == null
      ? null
      : createSendByKey({
          perDay: deps.keySends.perDay,
          store: keyReads,
          readerOf: keyReaderOf,
          keyOf: (account) => access.writerFor(account),
          sends: (account) => createSendJournal(deps.db, account),
          fingerprintOf,
          clock,
        });
  const sender = createOutboundSender({
    ...(sendByKey !== null && { sendByKey }),
    accounts,
    resolver,
    clock,
    checkByKey: createKeySendCheck({
      store: keyReads,
      readerOf: keyReaderOf,
      sends: (account) => createSendJournal(deps.db, account),
    }),
  });
  const reread = createReread({ accounts, resolver, store: keyReads, readerOf: keyReaderOf, ingest });
  const linkServiceReaderOf = deps.linkServiceReaderOf ?? null;
  const linkServiceKeys =
    deps.credentialKeys === null || linkServiceReaderOf === null
      ? null
      : createLinkServiceKeyStore(deps.adminDb, deps.credentialKeys);
  const linkService = createLinkServiceSettings({
    keys: linkServiceKeys,
    readerOf: linkServiceReaderOf,
    now: () => clock.now(),
  });
  const readLinkHours = createReadLinkHoursJob({
    keys: linkServiceKeys,
    readerOf: linkServiceReaderOf,
    store: createDrizzleLinkHourStore(deps.db, deps.adminDb),
    now: () => clock.now(),
  });
  const instagramAccounts =
    deps.credentialKeys === null ? null : createInstagramAccountStore(deps.adminDb, deps.credentialKeys);
  const instagramAuth = createInstagramAuth(deps.instagram.fetch, () => clock.now());
  const instagram = createInstagramConnection({
    store: instagramAccounts,
    auth: instagramAuth,
    redirectUri: deps.instagram.redirectUri,
    now: () => clock.now(),
  });
  const x = createXConnection({
    store: deps.credentialKeys === null ? null : createXAccountStore(deps.adminDb, deps.credentialKeys),
    auth: createXAuth(deps.x.fetch, () => clock.now()),
    redirectUri: deps.x.redirectUri,
    now: () => clock.now(),
  });
  const readInstagram = createReadInstagramJob({
    accounts: instagramAccounts,
    auth: instagramAuth,
    readerOf: createInstagramReader(deps.instagram.fetch),
    insights: createDrizzleMediaInsightStore(deps.db),
    now: () => clock.now(),
  });
  const accountJobQueue = createDrizzleAccountJobs(deps.adminDb);
  const { fanNotes } = deps;
  const readFanNotes =
    fanNotes === undefined
      ? null
      : createReadFanNotesJob({
          accounts: async () => {
            const found: KeyLinkedAccount[] = [];
            for (const platform of PlatformSchema.options)
              for (const link of (await ledger.modelLinks(platform)).values()) {
                const account = await keyReads.linked({
                  creatorId: CreatorIdSchema.parse(link.creatorId),
                  id: PlatformAccountIdSchema.parse(link.platformAccountId),
                });
                if (account !== null) found.push(account);
              }
            return found;
          },
          readerOf: keyReaderInBackground,
          store: fanNotes,
          clock,
        });
  const vaultStore = createDrizzleVaultStore(deps.db);
  const vaultReads = createVaultReads(vaultStore);
  const askVaultSync = createAskVaultSync({
    accounts,
    jobs: accountJobQueue,
    platforms: resolver.platforms,
    onAsked: deps.onVaultSyncAsked,
  });
  return {
    name: 'connectors',
    outboundSender: sender,
    ...(deps.keySends != null && {
      withdraw: createWithdrawByKey({
        accounts,
        store: keyReads,
        keyOf: (account) => access.writerFor(account),
      }),
    }),
    writes: sender,
    reread,
    storyPictures: createStoryPictures({
      store: keyReads,
      readerOf: async ({ platform }) => {
        const reads = deps.salesFeeds[platform]?.messageReads;
        const kept = (await salesFeedKeys?.find(platform)) ?? null;
        return reads === undefined || kept?.key == null || kept.state !== 'connected'
          ? null
          : reads(kept.key);
      },
      fetchImage: deps.storyImage ?? createAvatarFetch(),
    }),
    sessions,
    scriptsWriterOf: async (platformAccountId) => {
      for (const platform of PlatformSchema.options) {
        const scripts = deps.salesFeeds[platform]?.scripts;
        if (scripts === undefined) continue;
        const links = await ledger.modelLinks(platform);
        const link = [...links].find(([, to]) => to.platformAccountId === platformAccountId);
        if (link === undefined) continue;
        const key = (await salesFeedKeys?.find(platform))?.key ?? null;
        return key === null
          ? { kind: 'no_key' }
          : { kind: 'ready', writer: scripts(key), platformModelId: link[0] };
      }
      return { kind: 'not_linked' };
    },
    routes: createConnectorRoutes({ sessions, accounts, linkUser: deps.linkUser }),
    jobs: {
      dispatch: createDispatchJob({
        accounts,
        jobs: accountJobQueue,
        resolver,
        clock,
        ...(deps.random === undefined ? {} : { random: deps.random }),
      }),
      poll: createPollJob(pollJobs),
      reconcile: createReconcileJob(accountJobs),
      readByKey: createReadByKeyJob({
        store: keyReads,
        readerOf: keyReaderInBackground,
        ...(deps.fanNotes === undefined ? {} : { fanNotes: deps.fanNotes }),
        ingest,
        clock,
      }),
      readConversation: createReadConversationJob(accountJobs),
      readSales: (logger, correlationId, woken = false) => salesFeeds.read(logger, correlationId, woken),
      checkSales: (payload, logger, correlationId) => salesFeeds.autoCheck(payload, logger, correlationId),
      readDailyStats: (logger, correlationId) => salesFeeds.readDailyStats(logger, correlationId),
      readLinkHours: async (logger) => {
        await readLinkHours(logger);
      },
      readFanNotes: async (logger) => {
        await readFanNotes?.(logger);
      },
      readKeyRights: (logger) => access.readDue(logger),
      readInstagram: async (logger) => {
        await readInstagram(logger);
      },
      copyAvatar: (payload, logger) => salesFeeds.copyAvatar(payload, logger),
      vaultSync: createVaultSyncJob({
        accounts,
        resolver,
        store: vaultStore,
        clock,
        onSynced: deps.onVaultSynced,
      }),
    },
    askConversationRead: createAskConversationRead({
      accounts,
      jobs: accountJobQueue,
      platforms: resolver.platforms,
      clock,
    }),
    vaultRoutes: (options) =>
      createVaultRoutes(vaultReads, {
        ...options,
        askSync: askVaultSync,
        preview: createVaultPreview({ accounts, resolver, store: vaultStore, clock }),
      }),
    vault: vaultReads,
    platformReads: createPlatformReads({
      accounts,
      resolver,
      clock,
      ...(sendByKey !== null && {
        byKey: createKeyOffers({
          store: keyReads,
          readerOf: keyReaderOf,
          sends: (account) => createSendJournal(deps.db, account),
        }),
      }),
    }),
    profileBioOf: (creatorId) => accounts.profileBioOf(creatorId),
    vaultFiles: createVaultFiles({ accounts, resolver, clock }),
    fanMediaFiles: createFanMediaFiles({ accounts, resolver, clock }),
    avatarRoutes: (guard) => createAvatarRoutes(avatars, guard),
    aiSessionRoutes: (guard) => createAiSessionRoutes(sessions, guard, () => clock.now()),
    aiSessions: () => aiSessionsOf(sessions, clock.now()),
    creatorEarningsRoutes: (guard) =>
      createCreatorEarningsRoutes(createCreatorEarningsReader(deps.db), guard, () => clock.now()),
    instagramRoutes: (options) => createInstagramRoutes(instagram, deps.db, options),
    xRoutes: (options) => createXRoutes(x, options),
    linkServiceRoutes: (options) => createLinkServiceRoutes(linkService, options),
    detectedLinks: () => linkService.detectedLinks(),
    salesFeedRoutes: (options) => createSalesFeedRoutes(salesFeeds, access, options),
    chatterWorkRoutes: (guard) =>
      createChatterWorkRoutes(createReadChatterWork(createDrizzleChatterWorkStore(deps.db), clock), guard),
    salesFeedTeamRoutes: (options) => createSalesFeedTeamRoutes(salesFeeds.team, options),
    salesFeedStates: () => salesFeeds.list(),
    invitationChatterLinks,
    teamRemovals: (userId) => salesFeeds.team.removals(userId),
    reads: createConnectorReads({ store: createDrizzleConnectorReadsStore(deps.db), team: teamStore }),
    salesFeedDeliveryRoutes: createSalesFeedDeliveryRoutes(salesFeeds),
  };
}

/**
 * Where a platform posts its deliveries; only over HTTPS, the platform would refuse anything else, except this machine
 * over HTTP in the recette sandbox (`loopback`, ADR 0075).
 */
function salesFeedWebhookUrl(base: string | null, platform: string, loopback: boolean): string | null {
  if (base === null) return null;
  const url = new URL(`v1/webhooks/sales-feeds/${platform}`, base.endsWith('/') ? base : `${base}/`);
  if (url.protocol === 'https:') return url.toString();
  return loopback && url.protocol === 'http:' && url.hostname === '127.0.0.1' ? url.toString() : null;
}
