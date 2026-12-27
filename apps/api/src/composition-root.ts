import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { FastifyRateLimitStoreCtor } from '@fastify/rate-limit';
import {
  cardRereadHasRoom,
  CreatorIdSchema,
  CustomOrderIdSchema,
  JOB_PAYLOADS,
  type CreatorId,
  type FanId,
  type MessageId,
  type UserId,
} from '@impera/contracts';
import { createDbClient, withAdmin, type Database, type DbClient } from '@impera/db';
import { createPersistentCallLog, DEFAULT_LLM_CONFIG, type LlmCallStore, type LlmGateway } from '@impera/llm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Task, TaskList } from 'graphile-worker';
import type { Pool } from 'pg';

import {
  createAuth,
  createRequireRecentLogin,
  createRequireRole,
  currentUserById,
  type Auth,
  type RequireRole,
} from './auth';
import { createAuthRoutes } from './auth-routes';
import { publishBudgetThreshold } from './budget-events';
import type { Config } from './config';
import { cronKnownSince } from './crontab';
import { assertDatabaseRoles, assertNoForeignAccess } from './database-roles';
import { createInvitationLinkRoutes } from './invitation-links';
import { createJobQueue, defineTask, type JobQueue } from './jobs';
import { createAppLlm } from './llm';
import { createDrizzleLlmCallStore } from './llm-call-store';
import type { Logger } from './logger';
import type { AccountingModule } from './modules/accounting';
import type { AgentModule } from './modules/agent';
import type { AlertsModule } from './modules/alerts';
import {
  createAgencyAlerts,
  createAlertRouter,
  createOwnersNotify,
  createSessionReminders,
} from './modules/alerts';
import type { BackupsModule } from './modules/backups';
import type {
  AvatarPorts,
  ConnectorRegistry,
  ConnectorsModule,
  LinkServiceReader,
  SalesFeedRegistry,
} from './modules/connectors';
import { confinePinnedGets } from './modules/connectors';
import type { ContentDropsModule, DropStorage } from './modules/content-drops';
import type { ContractorsModule } from './modules/contractors';
import type { ConversationsModule, DraftComposer } from './modules/conversations';
import { createCreatorDecisionsModule, type CreatorDecisionsModule } from './modules/creator-decisions';
import type { CreatorQuestionsModule } from './modules/creator-questions';
import type { CreatorTasksModule } from './modules/creator-tasks';
import type { CreatorWeekModule } from './modules/creator-week';
import type { CustomOrdersModule } from './modules/custom-orders';
import type { FanSourcesModule } from './modules/fan-sources';
import type { FansModule } from './modules/fans';
import type { InstagramCaptionsModule } from './modules/instagram-captions';
import { invoiceReadsForContractors, invoiceRequeue, type InvoicingModule } from './modules/invoicing';
import type { MediaModule } from './modules/media';
import type { MorningBriefModule } from './modules/morning-brief';
import type { NotificationsModule } from './modules/notifications';
import { payReadsForContractors, type PayrollModule } from './modules/payroll';
import type { PersonaModule } from './modules/persona';
import type { PlaygroundModule } from './modules/playground';
import type { ProvidersModule } from './modules/providers';
import type { ReleasesModule } from './modules/releases';
import type { RewardsModule } from './modules/rewards';
import { createShiftAccessReader, type SchedulingModule } from './modules/scheduling';
import type { ScriptsModule } from './modules/scripts';
import type { SupervisionModule } from './modules/supervision';
import type { TeamModule } from './modules/team';
import type { TelegramModule } from './modules/telegram';
import type { TrendsModule } from './modules/trends';
import type { WeeklyReviewModule } from './modules/weekly-review';
import { createClientErrorRoutes } from './observability/client-errors';
import { INERT_ERROR_REPORTER, type ErrorReporter } from './observability/error-reporter';
import { applyOwnerRemovalsUnscoped, createOwnersRoutes, relayOwnerAlertsUnscoped } from './owners';
import { createPwnedPasswordsCheck, type PasswordBreachCheck } from './password-breaches';
import { createPasswordResetRoutes } from './password-reset';
import {
  postgresRateLimitStore,
  purgeRateLimitCounters,
  rateLimitPoolOptions,
  warmRateLimitPool,
} from './rate-limit-store';
import { checkReadiness, sharedReadiness, type Readiness } from './readiness';
import { installSandboxGuard, sandboxOf, sdkBaseUrlsOf } from './sandbox';
import { createSecuritySettingsRoutes } from './security-settings';
import { closeExpiredViewsUnscoped, createViewAsRoutes, createViewReader } from './view-as';
import { wireAccounting } from './wiring/accounting';
import { wireAgent } from './wiring/agent';
import { wireAiBudget } from './wiring/ai-budget';
import { wireAiUsage } from './wiring/ai-usage';
import { wireAlerts } from './wiring/alerts';
import { wireAudit } from './wiring/audit';
import { wireBackups } from './wiring/backups';
import { wireConnectors } from './wiring/connectors';
import { wireContentDrops } from './wiring/content-drops';
import { wireContractors, type InvoiceBuckets } from './wiring/contractors';
import { wireConversations } from './wiring/conversations';
import { wireCreatorArchive } from './wiring/creator-archive';
import { wireCreatorLimits } from './wiring/creator-limits';
import { wireCreatorMessages } from './wiring/creator-messages';
import { wireCreatorQuestions } from './wiring/creator-questions';
import { wireCreatorTasks } from './wiring/creator-tasks';
import { wireCreatorWeek } from './wiring/creator-week';
import { wireCustomOrders } from './wiring/custom-orders';
import { wireFanArrival } from './wiring/fan-arrival';
import { wireFanSources } from './wiring/fan-sources';
import { wireFans } from './wiring/fans';
import { wireFansOnline } from './wiring/fans-online';
import { wireInbox } from './wiring/inbox';
import { wireInstagramCaptions } from './wiring/instagram-captions';
import { wireInvoicing } from './wiring/invoicing';
import { wireMcp } from './wiring/mcp';
import { wireMedia, wireVaultDescriptions } from './wiring/media';
import { wireMorningBrief } from './wiring/morning-brief';
import { wireNotifications } from './wiring/notifications';
import { wirePayroll } from './wiring/payroll';
import { wirePersona } from './wiring/persona';
import { wirePlayground } from './wiring/playground';
import { wireProviders } from './wiring/providers';
import { wirePublications } from './wiring/publications';
import { wireRedirectLinks } from './wiring/redirect-links';
import { wireReleases } from './wiring/releases';
import { wireRewards } from './wiring/rewards';
import { wireScheduling } from './wiring/scheduling';
import { wireScreenUsage } from './wiring/screen-usage';
import { wireScripts } from './wiring/scripts';
import type { JobWithTask, Shared } from './wiring/shared';
import { wireSupervision } from './wiring/supervision';
import { wireTeam } from './wiring/team';
import { wireTelegram } from './wiring/telegram';
import { wireTrends } from './wiring/trends';
import { wireWeeklyReview } from './wiring/weekly-review';

/** Every business module, wired. */
interface Modules {
  readonly alerts: AlertsModule;
  readonly backups: BackupsModule;
  readonly rewards: RewardsModule;
  readonly connectors: ConnectorsModule;
  readonly conversations: ConversationsModule;
  readonly fans: FansModule;
  readonly persona: PersonaModule;
  readonly agent: AgentModule;
  readonly media: MediaModule;
  readonly notifications: NotificationsModule;
  readonly creatorTasks: CreatorTasksModule;
  /** Her drops and her coffre (ADR 0044, ADR 0163): its reads, for the owner's weekly review and the tests. */
  readonly contentDrops: ContentDropsModule;
  /** Her week (ADR 0140): its job, called by the tests at a Sunday evening of their choosing. */
  readonly creatorWeek: CreatorWeekModule;
  /** « À décider », hers (ADR 0164): its door for the code that asks, called by the tests. */
  readonly creatorDecisions: CreatorDecisionsModule;
  readonly creatorQuestions: CreatorQuestionsModule;
  readonly releases: ReleasesModule;
  /** Custom orders (ADR 0159): its cam proposal, read by the agent, called by the tests. */
  readonly customOrders: CustomOrdersModule;
  /** The captions proposed for her Reels (ADR 0164 § 9): its job, called by the tests. */
  readonly instagramCaptions: InstagramCaptionsModule;
  readonly supervision: SupervisionModule;
  /** The owner's weekly review (ADR 0194): his settings and priorities. */
  readonly weeklyReview: WeeklyReviewModule;
  readonly morningBrief: MorningBriefModule;
  readonly fanSources: FanSourcesModule;
  readonly providers: ProvidersModule;
  readonly team: TeamModule;
  readonly scheduling: SchedulingModule;
  readonly scripts: ScriptsModule;
  readonly trends: TrendsModule;
  readonly contractors: ContractorsModule;
  readonly payroll: PayrollModule;
  readonly invoicing: InvoicingModule;
  readonly accounting: AccountingModule;
  /** Null in the worker, or when its persona cannot be read: the API starts without the playground and says why. */
  readonly playground: PlaygroundModule | null;
  /** Null without CREDENTIALS_ENCRYPTION_KEYS: a bot token is never kept unsealed (ADR 0020 §5). */
  readonly telegram: TelegramModule | null;
}

/** What both entry points (API and worker) are built from. */
export interface App {
  readonly modules: Modules;
  /** Application role: RLS applies; tenant access goes through `withTenant`. */
  readonly db: DbClient;
  /** Service role (ADR 0087): `withAdmin`, the job queue, the migration status. It crosses creators and owns nothing. */
  readonly adminDb: DbClient;
  readonly jobs: JobQueue;
  /** `llm_calls` for the LLM gateway's journal: one daily cap for the API and the worker, across restarts. */
  readonly llmCalls: LlmCallStore;
  /** Whether a password is known from a data breach (ADR 0046 § 4): checked wherever a password is chosen. */
  readonly passwordBreaches: PasswordBreachCheck;
  /** Dashboard authentication (Better Auth); routes guard themselves with `requireRole`. */
  readonly auth: Auth;
  readonly requireRole: RequireRole;
  /** Mounted under `/v1` by the server. */
  readonly routes: readonly FastifyPluginAsyncZod[];
  /** Run by the worker. */
  readonly tasks: TaskList;
  readonly readiness: () => Promise<Readiness>;
  /**
   * The API's rate limit counters, shared by every instance through Postgres (ADR 0027), on a small pool of their
   * own with a statement timeout. The worker builds it unused: its pool opens no connection until a first request.
   */
  readonly rateLimitStore: FastifyRateLimitStoreCtor;
  /** Where production errors go (OPS-18): the server's 5xx, the worker's failed jobs, the dashboard's reports. */
  readonly errorReporter: ErrorReporter;
  /** Closes the queue and the pools; the server and the worker are stopped before. */
  shutdown(): Promise<void>;
}

/**
 * A path from the repository root, as the terminal playground reads it: `src/` in development and `dist/` once
 * built both sit two levels under it. An absolute path is kept as is.
 */
const fromRepoRoot = (path: string): string =>
  resolve(fileURLToPath(new URL('../../../', import.meta.url)), path);

/**
 * The fonts of the invoices' PDFs, beside their renderer: `src/` in development and `dist/` once built both sit one
 * level under `apps/api`, and the image copies the folder to the same place (Dockerfile).
 */
const INVOICE_FONTS_DIR = fileURLToPath(new URL('../src/modules/invoicing/infra/fonts/', import.meta.url));
/** The fonts of the script cards (SC-01 lot b), laid out like the invoices' ones. */
const CARD_FONTS_DIR = fileURLToPath(new URL('../src/modules/scripts/infra/fonts/', import.meta.url));

/**
 * Production only: when the rate job was first scheduled, so that a currency that never got a rate is alerted too
 * (ADR 0033). Elsewhere a database without rates is the normal case, and pay gets `null`: no such alert, ever. A
 * failed read throws, never reads as « never scheduled ».
 */
export const rateJobSince = (
  config: Pick<Config, 'NODE_ENV'>,
  adminDb: Pick<Database, 'execute'>,
): (() => Promise<Date | null>) | null =>
  config.NODE_ENV === 'production' ? () => cronKnownSince(adminDb, 'payroll.fetch_exchange_rates') : null;

const POOL_OPTIONS = { connectionTimeoutMillis: 5_000, idleTimeoutMillis: 30_000 };

export interface AppOptions {
  /** Only the production HTTP entry point opens connections for the request counters. */
  readonly warmCounters?: boolean;
  /** Tests plug a `FakeConnector` or FakeReveal here; the real adapters otherwise (Reveal's private API, P2-02). */
  readonly connectorRegistry?: ConnectorRegistry;
  /** Tests plug FakeReveal's CRM API here; Reveal's own (`api.reveal.me`) otherwise. */
  readonly salesFeeds?: SalesFeedRegistry;
  /** Tests plug a redirect service in memory here; the service over HTTPS otherwise (ADR 0120 § 3). */
  readonly linkServiceReaderOf?: (key: string) => LinkServiceReader;
  /** Tests plug Instagram's answers here; Meta's official API over HTTPS otherwise (ADR 0120 § 1). */
  readonly instagramFetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Tests only: X's answers. */
  readonly xFetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Tests plug a composer with fixed bubbles here; the agent's composer otherwise, on the app's gateway. */
  readonly composer?: DraftComposer;
  /**
   * Her answers are written during the usual wait, then held until its end: always, except beside a composer plugged by
   * a test, whose answer is written at once. A test on the agent's own composer says false.
   */
  readonly answersAhead?: boolean;
  /** Tests plug a vision with a fixed description here, for a marked post's captures; the app's gateway otherwise. */
  readonly trendVision?: Pick<LlmGateway, 'describeTrendCaptures'>;
  /** Tests plug a vision with a fixed description here, for her dropped media (ADR 0083); the app's gateway otherwise. */
  readonly dropVision?: Pick<LlmGateway, 'describeDrop' | 'transcribe' | 'promptHashes'>;
  /** Tests plug a voice with fixed texts here, for « Écrire les textes » (ADR 0100); the app's gateway otherwise. */
  readonly scriptTextsVoice?: Pick<LlmGateway, 'writeScriptTexts'>;
  /** Tests plug a brain with a fixed synthesis here, for her sent scripts (ADR 0083 § 6); the app's gateway otherwise. */
  readonly scriptBrain?: Pick<LlmGateway, 'summarizeScript' | 'promptHashes'>;
  /** Tests plug a voice with a fixed post here, for her channel's posts (ADR 0080 § 5); the app's gateway otherwise. */
  readonly channelVoice?: Pick<LlmGateway, 'channelPost'>;
  /** Tests only: another voice than the gateway's for the captions of her Reels (ADR 0164 § 9). */
  readonly captionVoice?: Pick<LlmGateway, 'proposeCaptions'>;
  /** Tests only: another voice than the gateway's for the texts of her releases (ADR 0205 § 7). */
  readonly releaseVoice?: Pick<LlmGateway, 'writeRelease'>;
  /** The worker serves no HTTP, so it starts no playground (its sessions live in the API's memory). */
  readonly withPlayground?: boolean;
  /** Tests plug the invoices' two buckets here, to read what the jobs wrote; the configuration's otherwise. */
  readonly invoiceBuckets?: InvoiceBuckets;
  /**
   * Tests set pay's clock here, to issue a document whose delay to answer is already over (EQ-06 lot 6); the system's
   * otherwise. The database keeps its own: every step of an acceptance is checked on `now()`.
   */
  readonly payrollClock?: () => Date;
  /**
   * Tests set the team's clock here, to make a member leave on a day already past and read the fortnight of his
   * departure (EQ-14); the system's otherwise. A departure is the day it is said: nothing else ever back-dates one.
   */
  readonly teamClock?: () => Date;
  /** Tests only: the clock of « À décider » (ADR 0164), to pass a question's end. */
  readonly decisionsClock?: () => Date;
  /** Tests only: the clock of « Demander à la modèle » (ADR 0210). */
  readonly questionsClock?: () => Date;
  /** Tests only: the releases' clock. */
  readonly releasesClock?: () => Date;
  /** Tests only: the clock « Ton point du matin » is read at. */
  readonly briefClock?: () => Date;
  /** Tests only: the clock of the Dashboard and of Lyah's nights, so that a night's facts never straddle its start. */
  readonly supervisionClock?: () => Date;
  /**
   * Tests set the connectors' clock here, to make an unreachable register last a quarter of an hour (Telegram P3-12);
   * the system's otherwise.
   */
  readonly connectorsClock?: () => Date;
  /**
   * Tests set the clock of a chatter's access window here, to open or close it without waiting for his shift (ADR 0025,
   * EQ-13); the system's otherwise.
   */
  readonly accessClock?: () => Date;
  /**
   * Tests plug the photo copy's fetch and store here (CRM-07 a2b): FakeReveal's addresses are invented and MinIO is not
   * started for it; the platform's image server and the media bucket otherwise.
   */
  readonly creatorAvatars?: Pick<AvatarPorts, 'fetch' | 'store'>;
  /**
   * Tests plug her content's storage here, to read a script's archive without an object store (SC-03 c); the media
   * bucket otherwise.
   */
  readonly dropStorage?: DropStorage;
  /** Tests plug a check here that never leaves the machine; the Pwned Passwords range API otherwise. */
  readonly passwordBreaches?: PasswordBreachCheck;
  /** The entry points give the one they started (`startErrorReporting`); inert otherwise (tests, scripts). */
  readonly errorReporter?: ErrorReporter;
}

/** Wires every business module by hand (no DI container, coding.md). Called once by each entry point. */
/**
 * The check of known-breached passwords (ADR 0046 § 4), or, with `PASSWORD_BREACH_CHECK=off` outside production (config
 * refuses it there), none: every password passes, said once in amber at start (recette MOT-14).
 */
export function breachCheckOf(config: Config, logger: Logger): PasswordBreachCheck {
  // ADR 0075: the sandbox reaches nothing outside this machine, the breach list included; left on, every password
  // set in the recette would fail as « the check does not answer ».
  if (sandboxOf(config) !== null) {
    logger.warn('password breach check is off in the recette sandbox (ADR 0075)');
    return () => Promise.resolve(false);
  }
  if (config.PASSWORD_BREACH_CHECK === 'on') return createPwnedPasswordsCheck();
  logger.warn('password breach check is off: development only (PASSWORD_BREACH_CHECK)');
  return () => Promise.resolve(false);
}

export async function createApp(config: Config, logger: Logger, options: AppOptions = {}): Promise<App> {
  // ADR 0075: in the recette sandbox, the guard goes on `fetch` before any module captures it.
  const sandbox = sandboxOf(config);
  if (sandbox !== null) {
    installSandboxGuard(sandbox, logger);
    // The GETs that go through `node:https` rather than `fetch`: the link service, the avatars, the vault's files.
    confinePinnedGets(true);
  }
  const db = createDbClient(config.DATABASE_URL, { ...POOL_OPTIONS, max: config.DATABASE_POOL_MAX });
  const adminDb = createDbClient(config.DATABASE_SERVICE_URL, {
    ...POOL_OPTIONS,
    max: config.DATABASE_SERVICE_POOL_MAX,
  });
  const counterOptions = rateLimitPoolOptions(config.RATE_LIMIT_POOL_MAX, options.warmCounters === true);
  const rateLimitDb = createDbClient(config.DATABASE_URL, counterOptions);
  // The connections this process may hold, for the budget of the pooler (ADR 0152 § 2, deploy.md).
  logger.info(
    {
      app: config.DATABASE_POOL_MAX,
      service: config.DATABASE_SERVICE_POOL_MAX,
      rateLimit: config.RATE_LIMIT_POOL_MAX,
      total: config.DATABASE_POOL_MAX + config.DATABASE_SERVICE_POOL_MAX + config.RATE_LIMIT_POOL_MAX,
    },
    'database connection budget of this process',
  );
  // A client losing its connection must not crash the process; the next query reconnects.
  for (const [role, pool] of [
    ['app', db.pool],
    ['service', adminDb.pool],
    ['rate_limit', rateLimitDb.pool],
  ] satisfies [string, Pool][]) {
    const onError = (error: Error): void => {
      logger.warn({ err: error, role }, 'database client error');
    };
    pool.on('error', onError);
    pool.on('connect', (client) => client.on('error', onError));
  }
  // A role that silences RLS (or skips it), or a service role that could change a structure, must stop the process.
  try {
    await assertDatabaseRoles(db.db, adminDb.db);
    await assertNoForeignAccess(adminDb.db, config.NODE_ENV === 'production', {
      warn: (message) => {
        logger.warn(message);
      },
      info: (message) => {
        logger.info(message);
      },
    });
  } catch (error) {
    await Promise.all([db.close(), adminDb.close(), rateLimitDb.close()]);
    throw error;
  }
  if (counterOptions.min > 0) await warmRateLimitPool(rateLimitDb.db, counterOptions.min, logger);
  const jobs = await createJobQueue(adminDb.pool);
  const auth = createAuth(config, db.db, logger);
  // A chatter's shift opens his creators for its length (ADR 0025, EQ-13), read at each of his requests.
  const shiftCreators = createShiftAccessReader(db.db, {
    logger,
    ...(options.accessClock !== undefined && { now: options.accessClock }),
  });
  // « Voir comme » (EQ-19): the view open on a session, read at each request by the guard.
  const views = createViewReader(db.db, adminDb.db, shiftCreators);
  const requireRole = createRequireRole(auth, db.db, shiftCreators, views);
  const passwordBreaches = options.passwordBreaches ?? breachCheckOf(config, logger);
  const errorReporter = options.errorReporter ?? INERT_ERROR_REPORTER;
  const shared: Shared = {
    config,
    logger,
    db: db.db,
    adminDb: adminDb.db,
    requireRole,
    recentLogin: createRequireRecentLogin(auth, db.db),
  };

  // Each module is built by its own `wiring/` file (ADR 0047 § 3); this file keeps the order and what they share.
  const fans = wireFans(shared);
  const fanArrival = wireFanArrival(shared);
  const fansOnline = wireFansOnline(shared, options.connectorsClock);
  const connectors = wireConnectors(shared, {
    ingest: (input) => conversations.module.ingestMessage(input),
    // A conversation Reveal no longer lets read whole, held for a human (grande recette 04/12, L09-07).
    handOffUnreadable: (input) => conversations.module.handOffUnreadable(input),
    // Each fan's seniority, read once by the poll and kept on his row (« fan repris », 03/12/2026).
    seniority: fans.module,
    // The team's note about each fan on the platform, copied beside him (ADR 0018, avenant du 25/12/2026).
    fanNotes: fans.module,
    // How many of her fans are online, a number each quarter of an hour (`fans-online`).
    ...(config.REVEAL_FANS_ONLINE === 'on' && { onlineCounts: fansOnline.module }),
    // Her welcome's second and third messages, which the platform does not give (`fan-arrival`).
    welcomeTexts: (creatorId) => fanArrival.module.reads.welcomeTexts(creatorId),
    // The import of her native scripts, queued behind each vault sync the owner asks (ADR 0099 § 1 time 2).
    onVaultSyncAsked: (input) => scripts.module.askImport(input),
    // The description of the vault's media still without a file, queued behind each sync that went through (ADR 0113).
    onVaultSynced: (input) => vaultDescriptions.vault.enqueue(input),
    // The member made by `team`, the account linked by this module's own write, in one transaction (ADR 0076 § 3).
    invite: (actor, input) =>
      team.module.invites(connectors.module.invitationChatterLinks).fromPlatform(actor, input),
    // The extension's « Sync » (ADR 0066 § 7): the person the link names, read as a session would read him.
    linkUser: async (token) => {
      const holder = await trends.module.linkHolder(token);
      return holder === null ? null : currentUserById(db.db, shiftCreators, holder.userId);
    },
    ...(options.connectorRegistry !== undefined && { registry: options.connectorRegistry }),
    ...(options.salesFeeds !== undefined && { salesFeeds: options.salesFeeds }),
    ...(options.linkServiceReaderOf !== undefined && { linkServiceReaderOf: options.linkServiceReaderOf }),
    ...(options.instagramFetch !== undefined && { instagramFetch: options.instagramFetch }),
    ...(options.xFetch !== undefined && { xFetch: options.xFetch }),
    ...(options.connectorsClock !== undefined && { now: options.connectorsClock }),
    ...(options.creatorAvatars !== undefined && { avatars: options.creatorAvatars }),
  });
  // « Essai réel » (ADR 0091 § 7) reaches the gateway built below, on these keys, only when the owner clicks.
  const providers = await wireProviders(shared, (provider) => llm.gateway.testConnection(provider));
  const alerts = wireAlerts(shared);
  const media = await wireMedia(shared);
  const llmCalls = createDrizzleLlmCallStore(adminDb.db);
  // The day's calls of both processes, reloaded every 30 s: one daily cap for the API and the worker.
  const llmLog = await createPersistentCallLog(llmCalls, {
    timeZone: DEFAULT_LLM_CONFIG.dailyBudget.timeZone,
    refreshEveryMs: 30_000,
    onError: (error) => {
      logger.warn({ err: error }, 'llm_calls not written or not reloaded');
    },
  });
  // The owner's AI budget, read before the gateway is built: its first call already uses it.
  const aiBudget = await wireAiBudget(shared);
  const llm = createAppLlm({
    log: llmLog,
    caps: aiBudget.module.caps,
    credentials: providers.module.apiKeySource,
    savedModels: providers.module.savedModelSource,
    reportRefusedKey: (provider, kind) => providers.module.reportRefusedKey(provider, kind),
    publishBudget: (crossing) => publishBudgetThreshold(adminDb.db, crossing),
    logger,
    ...(sandbox !== null && { baseUrls: sdkBaseUrlsOf(sandbox) }),
  });
  const creatorLimits = wireCreatorLimits(shared);
  const persona = wirePersona(shared, { creatorLimits: creatorLimits.module });
  const redirectLinks = wireRedirectLinks(shared, { detectLinks: connectors.module.detectedLinks });
  const team = wireTeam(shared, {
    persona: persona.module,
    connectors: connectors.module,
    ...(options.teamClock !== undefined && { now: options.teamClock }),
  });
  // Before the planning: her calendar link's feed reads her agenda (CR-05 lot c2).
  const notifications = wireNotifications(shared, {
    agencyTimeZone: () => agencyTimeZone(),
    creatorLimits: creatorLimits.module,
    // Late bound: her moments are those of her team's questions, which ring through this module.
    momentAfter: (creatorId, at) => creatorQuestions.module.momentAfter(creatorId, at),
  });
  const creatorTasks = wireCreatorTasks(shared, {
    notifications: notifications.module,
    activePersona: persona.activePersona,
    // Late bound: the orders look for a cam's room in her agenda, and her agenda shows the cams booked.
    bookedCams: (creatorId, from, to) => customOrders.module.bookedCamsOf(creatorId, from, to),
  });
  const creatorWeek = wireCreatorWeek(shared, { creatorTasks: creatorTasks.module });
  // Read at request time only: `backups` is built further down.
  const inbox = wireInbox(shared, {
    backup: () => backups.module.status(),
    salesFeeds: () => connectors.module.salesFeedStates(),
    aiSessions: () => connectors.module.aiSessions(),
  });
  const screenUsage = wireScreenUsage(shared);
  // The agency's time zone, read by the service role when a job or a notice needs it, long after the planning is
  // wired below: one door for every reader.
  const agencyTimeZone = (): Promise<string> =>
    withAdmin(adminDb.db, (tx) => scheduling.module.pay.agencyTimeZone(tx));
  const creatorMessages = wireCreatorMessages(shared, {
    allCreatorIds: persona.allCreatorIds,
    notify: notifications.module.notify,
    agencyTimeZone,
  });
  const customOrders = wireCustomOrders(shared, {
    creatorTasks: creatorTasks.module,
    creatorLimits: creatorLimits.module,
    contentDrops: () => contentDrops.module,
    persona: persona.module,
    phones: creatorMessages.module.phones,
    notify: notifications.module.notify,
    // Late bound: a ticket waits for the moments she chose for her team's questions.
    momentAfter: (creatorId, at) => creatorQuestions.module.momentAfter(creatorId, at),
    ...(options.questionsClock !== undefined && { clock: options.questionsClock }),
  });
  const creatorQuestions = wireCreatorQuestions(shared, {
    allCreatorIds: persona.allCreatorIds,
    persona: persona.module,
    creatorLimits: creatorLimits.module,
    creatorMessages: creatorMessages.module,
    notifications: notifications.module,
    ...(options.questionsClock !== undefined && { clock: options.questionsClock }),
  });
  const creatorDecisions = createCreatorDecisionsModule({
    db: shared.db,
    requireRole: shared.requireRole,
    // Late bound: the captions ask through this module's door, and this module asks them for other ideas.
    otherIdeas: { caption: (ask) => instagramCaptions.module.otherIdeas(ask) },
    notify: notifications.module.notify,
    ...(options.decisionsClock !== undefined && { clock: options.decisionsClock }),
  });
  const releases = wireReleases(shared, {
    gateway: options.releaseVoice ?? llm.gateway,
    contentDrops: () => contentDrops.module,
    activePersona: persona.activePersona,
    allCreatorIds: persona.allCreatorIds,
    // The owners hear of a removal nobody did, by an Impera notification; nothing while push is off.
    tellOwners: async (notice, at) => {
      const notify = notifications.module.notify;
      if (notify === null) return;
      await createOwnersNotify({
        adminDb: adminDb.db,
        agencyTimeZone,
        notify,
        onFailure: (step, error) => {
          logger.error({ err: error, step }, 'releases: an owner was not told');
        },
      })(notice, at);
    },
    ...(options.releasesClock !== undefined && { clock: options.releasesClock }),
  });
  // The person an extension link names, read as a session would read him: his creators and his shift's at each gesture
  // (ADR 0025), for the extension's doors of the shift (ADR 0109, amendement du 06/12). Bound late: `trends` comes after.
  const extensionLinkUser = async (token: string) => {
    const holder = await trends.module.linkHolder(token);
    return holder === null ? null : currentUserById(db.db, shiftCreators, holder.userId);
  };
  const scheduling = wireScheduling(shared, {
    persona: persona.module,
    creatorTasks: creatorTasks.module,
    notifications: notifications.module,
    // The popup's « Prendre mon poste » (Charles 06/12): the person the extension link names, as a session reads him.
    linkUser: extensionLinkUser,
  });
  // Late bound: her script drop reads the library's frozen versions, and the library asks her scripts through her content.
  const contentDrops = wireContentDrops(shared, {
    scriptVersions: {
      frozen: (versionId) => scripts.module.frozenVersion(versionId),
      card: (versionId, segmentKey, variant, moment) =>
        scripts.module.frozenCard(versionId, segmentKey, variant, moment),
      folderCard: (versionId, segmentKey, variant, moment) =>
        scripts.module.frozenFolderCard(versionId, segmentKey, variant, moment),
      freeze: (structureId, userId) => scripts.module.freezeForRequest(structureId, userId),
    },
    vision: options.dropVision ?? llm.gateway,
    brain: options.scriptBrain ?? llm.gateway,
    // The types of the videos she sells are the owner's lines of her grid (ADR 0163 § 7), read by their module.
    readyVideos: async (creatorId) =>
      (await customOrders.module.gridOf(CreatorIdSchema.parse(creatorId)))?.readyVideos ?? [],
    orderTakesDrop: (creatorId, orderId) =>
      customOrders.module.takesDrop(CreatorIdSchema.parse(creatorId), CustomOrderIdSchema.parse(orderId)),
    ...(options.dropStorage !== undefined && { storage: options.dropStorage }),
    // Late bound: the captions read her described drops, and her drops tell them of each description.
    onDescribed: (creatorId, mediaAssetId, correlationId) =>
      instagramCaptions.module.described(creatorId, mediaAssetId, correlationId),
  });
  const instagramCaptions = wireInstagramCaptions(shared, {
    gateway: options.captionVoice ?? llm.gateway,
    contentDrops: contentDrops.module,
    activePersona: persona.activePersona,
    asking: creatorDecisions.asking,
    ...(options.decisionsClock !== undefined && { clock: options.decisionsClock }),
  });
  const telegram = await wireTelegram(shared, {
    channelLinks: (creatorId) => redirectLinks.module.channelLinks(creatorId),
    channelVisuals: contentDrops.module.channelVisuals,
    // ADR 0162 § 3.2: the owners hear of a post before it leaves, by an Impera notification; nothing while push is off.
    channelPreview: (notice, at) => {
      const notify = notifications.module.notify;
      if (notify === null) return Promise.resolve(0);
      return createOwnersNotify({
        adminDb: adminDb.db,
        agencyTimeZone,
        notify,
        onFailure: (step, error) => {
          logger.error({ err: error, step }, 'telegram: a channel preview was not told to an owner');
        },
      })(notice, at);
    },
    channelWriter: { gateway: options.channelVoice ?? llm.gateway, activePersona: persona.activePersona },
  });
  // Publications (ADR 0181): one screen for every network, fed by each one's publishing as it is wired.
  const publications = wirePublications(shared, { telegram: telegram.module });
  // Her vault's files read by the connectors, described as her drops are, reduced by the drops' pictures (ADR 0113).
  const vaultDescriptions = wireVaultDescriptions(shared, {
    vision: options.dropVision ?? llm.gateway,
    files: connectors.module.vaultFiles,
    drops: contentDrops.module,
    budget: () => llm.gateway.health().budget,
  });
  const scripts = wireScripts(shared, {
    persona: persona.module,
    activePersona: persona.activePersona,
    contentDrops: contentDrops.module,
    connectors: connectors.module,
    cardFontsDir: CARD_FONTS_DIR,
    textsVoice: options.scriptTextsVoice ?? llm.gateway,
    creationOpen: config.REVEAL_SCRIPT_CREATION === 'on',
  });
  const contractors = wireContractors(shared, {
    scheduling: scheduling.module,
    requeue: invoiceRequeue,
    invoices: invoiceReadsForContractors,
    pay: payReadsForContractors,
    notify: notifications.module.notify,
    ...(options.invoiceBuckets !== undefined && { invoiceBuckets: options.invoiceBuckets }),
    ...(options.payrollClock !== undefined && { now: options.payrollClock }),
  });
  const payroll = wirePayroll(shared, {
    persona: persona.module,
    scheduling: scheduling.module,
    team: team.module,
    rateJobSince: rateJobSince(config, adminDb.db),
    ...(options.payrollClock !== undefined && { now: options.payrollClock }),
  });
  const invoicing = wireInvoicing(shared, {
    scheduling: scheduling.module,
    payroll: payroll.module,
    invoiceFontsDir: INVOICE_FONTS_DIR,
    invoiceBuckets: contractors.buckets,
    ...(options.payrollClock !== undefined && { now: options.payrollClock }),
  });
  const accounting = wireAccounting(shared, { scheduling: scheduling.module, invoicing: invoicing.module });
  const playground = await wirePlayground(shared, {
    llm,
    persona: persona.module,
    activePersona: persona.activePersona,
    personaVersion: persona.personaVersion,
    connectors: connectors.module,
    scripts: scripts.module,
    personaPath: fromRepoRoot(config.PLAYGROUND_PERSONA_PATH ?? 'personas/demo/v0.8.0.yaml'),
    trainingDir: fromRepoRoot(config.IMPERA_TRAINING_DIR ?? '.scratch/training'),
    enabled: options.withPlayground !== false,
  });
  const agent = wireAgent(shared, {
    llm,
    activePersona: persona.activePersona,
    persona: persona.module,
    fans: fans.module,
    alerts: alerts.module,
    scheduling: scheduling.module,
    scripts: scripts.module,
    connectors: connectors.module,
    customOrders: customOrders.module,
    ...(options.composer !== undefined && { composer: options.composer }),
  });
  const conversations = wireConversations(shared, {
    fans: fans.module,
    connectors: connectors.module,
    persona: persona.module,
    alerts: alerts.module,
    agent,
    media,
    answersAhead: options.answersAhead ?? options.composer === undefined,
    customOrders: customOrders.module,
    copilot: {
      // The copilot panel writes with the person's extension link (ADR 0086 § 8), read as a session would read him:
      // his creators and his shift's at each gesture (ADR 0025).
      linkUser: async (token) => {
        const holder = await trends.module.linkHolder(token);
        return holder === null ? null : currentUserById(db.db, shiftCreators, holder.userId);
      },
      allCreatorIds: persona.allCreatorIds,
      askRead: (ask) => connectors.module.askConversationRead(ask),
    },
    cardRereadRoom: () => cardRereadHasRoom(llm.gateway.health().budget),
  });
  const backups = wireBackups(shared);
  const audit = wireAudit(shared);
  const rewards = wireRewards(shared, { scheduling: scheduling.module });
  // ElevenLabs bills characters, not money: its month comes from its own check (ADR 0091 § 7).
  const aiUsage = wireAiUsage(shared, llm, () => providers.module.voiceQuota());
  const trends = wireTrends(shared, {
    gateway: options.trendVision ?? llm.gateway,
    activePersona: persona.activePersona,
    agenda: creatorTasks.module,
    contentDrops: contentDrops.module,
  });
  const supervision = wireSupervision(shared, {
    llm,
    activeVoice: agent.activeVoice,
    allCreatorIds: persona.allCreatorIds,
    conversations: conversations.module,
    payroll: payroll.module,
    scheduling: scheduling.module,
    pushOn: () => notifications.module.notify !== null,
    jobNames: () => Object.keys(tasks),
    salesFeeds: connectors.module.salesFeedStates,
    ...(options.supervisionClock !== undefined && { now: options.supervisionClock }),
  });
  const weeklyReview = wireWeeklyReview(shared, {
    allCreatorIds: persona.allCreatorIds,
    supervision: supervision.module,
    scheduling: scheduling.module,
    payroll: payroll.module,
    creatorWeek: creatorWeek.module,
    contentDrops: contentDrops.module,
    agencyTimeZone,
    // ADR 0194 § 1: the owners hear that their week is ready, by an Impera notification; nothing while push is off.
    announce: (() => {
      const notify = notifications.module.notify;
      return notify === null
        ? null
        : createOwnersNotify({
            adminDb: adminDb.db,
            agencyTimeZone,
            notify,
            onFailure: (step, error) => {
              logger.error({ err: error, step }, 'weekly-review: the week was not told to an owner');
            },
          });
    })(),
  });
  const fanSources = wireFanSources(shared, telegram.module);
  const morningBrief = wireMorningBrief(shared, {
    supervision: supervision.module,
    salesFeeds: connectors.module.salesFeedStates,
    creatorWeek: creatorWeek.module,
    notify: notifications.module.notify,
    // ADR 0202 § 1: only the owners who turned it on; nothing while push is off.
    announce:
      notifications.module.notify === null
        ? null
        : createOwnersNotify({
            adminDb: adminDb.db,
            agencyTimeZone,
            notify: notifications.module.notify,
            onFailure: (step, error) => {
              logger.error({ err: error, step }, 'morning-brief: an owner was not told');
            },
          }),
    ...(options.briefClock !== undefined && { clock: options.briefClock }),
  });
  const mcp = wireMcp(
    shared,
    shiftCreators,
    persona.module,
    fans.module,
    {
      drops: contentDrops.module,
      scripts: scripts.module,
    },
    scheduling.module,
    aiUsage.module,
    connectors.module,
    payroll.module,
    supervision.module,
    playground.module?.fanSim ?? null,
    conversations.module,
    creatorTasks.module,
  );

  const modules: Modules = {
    alerts: alerts.module,
    backups: backups.module,
    rewards: rewards.module,
    connectors: connectors.module,
    conversations: conversations.module,
    fans: fans.module,
    persona: persona.module,
    contentDrops: contentDrops.module,
    team: team.module,
    scheduling: scheduling.module,
    scripts: scripts.module,
    trends: trends.module,
    contractors: contractors.module,
    payroll: payroll.module,
    invoicing: invoicing.module,
    accounting: accounting.module,
    agent: agent.module,
    media: media.module,
    notifications: notifications.module,
    creatorTasks: creatorTasks.module,
    creatorWeek: creatorWeek.module,
    creatorDecisions,
    creatorQuestions: creatorQuestions.module,
    releases: releases.module,
    customOrders: customOrders.module,
    instagramCaptions: instagramCaptions.module,
    supervision: supervision.module,
    weeklyReview: weeklyReview.module,
    morningBrief: morningBrief.module,
    fanSources: fanSources.module,
    providers: providers.module,
    playground: playground.module,
    telegram: telegram.module,
  };

  /** The agency's alerts, or null (said once per run) while push is off: nothing else would ring. */
  const agencyAlerts = (jobLogger: Logger): ReturnType<typeof createAgencyAlerts> | null => {
    const notify = notifications.module.notify;
    if (notify === null) {
      jobLogger.warn('alerts: push is off, the agency’s alerts reach the Dashboard and the history only');
      return null;
    }
    return createAgencyAlerts({
      adminDb: adminDb.db,
      agencyTimeZone: () => withAdmin(adminDb.db, (tx) => scheduling.module.pay.agencyTimeZone(tx)),
      onShift: (creatorId, at) => scheduling.module.onShift(creatorId, at),
      notify,
      onFailure: (step, error) => {
        jobLogger.error({ err: error, step }, 'alerts: a step failed, the others went on');
      },
    });
  };

  // Each job has exactly one task, registered by the wiring of the module named in it (ADR 0047 § 3).
  const tasks: Record<JobWithTask, Task> = {
    ...conversations.tasks,
    ...connectors.tasks,
    ...providers.tasks,
    ...telegram.tasks,
    ...fans.tasks,
    ...backups.tasks,
    ...rewards.tasks,
    ...aiUsage.tasks,
    ...scheduling.tasks,
    ...team.tasks,
    ...contractors.tasks,
    ...payroll.tasks,
    ...invoicing.tasks,
    ...notifications.tasks,
    ...contentDrops.tasks,
    ...instagramCaptions.tasks,
    ...releases.tasks,
    ...vaultDescriptions.tasks,
    ...scripts.tasks,
    ...creatorTasks.tasks,
    ...customOrders.tasks,
    ...creatorQuestions.tasks,
    ...creatorWeek.tasks,
    ...weeklyReview.tasks,
    ...morningBrief.tasks,
    ...trends.tasks,
    // ADR 0096: the removal whose notice ended, then the owners told in the app of each change among them. The removal
    // never waits for push: with push off the alerts reach the history only.
    'owners.watch': defineTask(
      'owners.watch',
      JOB_PAYLOADS['owners.watch'],
      logger,
      async (_payload, context) => {
        const removals = await applyOwnerRemovalsUnscoped(adminDb.db);
        if (removals.applied > 0 || removals.lapsed > 0) {
          context.logger.warn(removals, 'owners: removals past their notice');
        }
        const notify = notifications.module.notify;
        if (notify === null) return;
        await relayOwnerAlertsUnscoped(adminDb.db, {
          notify,
          agencyTimeZone,
        });
      },
    ),
    // ADR 0150 lot 2: each alert of a creator's tab, to the roles it reaches; nothing while push is off.
    'alerts.route': defineTask(
      'alerts.route',
      JOB_PAYLOADS['alerts.route'],
      logger,
      async (_payload, context) => {
        const notify = notifications.module.notify;
        if (notify === null) {
          context.logger.warn('alerts: push is off, the alerts reach the history only');
          return;
        }
        const route = createAlertRouter({
          adminDb: adminDb.db,
          agencyTimeZone,
          onShift: (creatorId, at) => scheduling.module.onShift(creatorId, at),
          notify,
          onLinesUnread: (creatorId, error) => {
            context.logger.error({ err: error, creatorId }, 'alerts: her choices unread, the defaults apply');
          },
          onFailure: (step, error) => {
            context.logger.error({ err: error, step }, 'alerts: a step failed, the others went on');
          },
        });
        context.logger.info({ asked: await route(new Date()) }, 'alerts: routed');
      },
    ),
    // 27/11/2026 (Telegram back to the channels only): the agency's alerts to the owners, and the safety relays nobody
    // took, rung again every 5 minutes for an hour. Nothing while push is off.
    'alerts.agency': defineTask(
      'alerts.agency',
      JOB_PAYLOADS['alerts.agency'],
      logger,
      async (_payload, context) => {
        const agency = agencyAlerts(context.logger);
        if (agency === null) return;
        context.logger.info({ asked: await agency.route(new Date()) }, 'alerts: agency alerts routed');
      },
    ),
    'alerts.remind_safety': defineTask(
      'alerts.remind_safety',
      JOB_PAYLOADS['alerts.remind_safety'],
      logger,
      async (_payload, context) => {
        const agency = agencyAlerts(context.logger);
        if (agency === null) return;
        context.logger.info(
          { asked: await agency.remindSafety(new Date()) },
          'alerts: safety relays reminded',
        );
      },
    ),
    // 27/11/2026 (audit de robustesse R3): the owners told to reconnect the AI's platform sessions at the agency's hour,
    // once more an hour later, and 2 h before a token dies. Nothing while push is off.
    'alerts.remind_sessions': defineTask(
      'alerts.remind_sessions',
      JOB_PAYLOADS['alerts.remind_sessions'],
      logger,
      async (_payload, context) => {
        const notify = notifications.module.notify;
        if (notify === null) {
          context.logger.warn('alerts: push is off, the reminder to reconnect the sessions rings nowhere');
          return;
        }
        const remind = createSessionReminders({
          adminDb: adminDb.db,
          agencyTimeZone,
          clocks: () => connectors.module.sessions.clocks(),
          reminder: () => scheduling.module.sessionReminderClock(),
          notify,
          onFailure: (step, error) => {
            context.logger.error(
              { err: error, step },
              'alerts: a session reminder failed, the others went on',
            );
          },
        });
        context.logger.info({ asked: await remind(new Date()) }, 'alerts: session reminders');
      },
    ),
    'rate_limit.purge': defineTask(
      'rate_limit.purge',
      JOB_PAYLOADS['rate_limit.purge'],
      logger,
      async (_payload, context) => {
        context.logger.info(
          { removed: await purgeRateLimitCounters(db.db) },
          'rate limit: ended windows dropped',
        );
      },
    ),
    'view_as.close_expired': defineTask(
      'view_as.close_expired',
      JOB_PAYLOADS['view_as.close_expired'],
      logger,
      async (_payload, context) => {
        context.logger.info(
          { closed: await closeExpiredViewsUnscoped(adminDb.db) },
          'view as: ended views closed',
        );
      },
    ),
  };

  // What `conversations` says of a chatter and a fan (ADR 0025): the CRM's sheet and the panel's doubt read it alike.
  const fanAccess = {
    holds: (creatorId: CreatorId, fanId: FanId, userId: UserId) =>
      conversations.module.isFanHeldBy(creatorId, fanId, userId),
    traceOpening: (
      creatorId: CreatorId,
      fanId: FanId,
      trace: Parameters<typeof conversations.module.traceFanOpening>[2],
    ) => conversations.module.traceFanOpening(creatorId, fanId, trace),
    messageTexts: (creatorId: CreatorId, fanId: FanId, messageIds: readonly MessageId[]) =>
      conversations.module.fanMessageTexts(creatorId, fanId, messageIds),
  };
  return {
    modules,
    db,
    adminDb,
    jobs,
    llmCalls,
    auth,
    passwordBreaches,
    requireRole,
    routes: [
      createAuthRoutes(auth, db.db, adminDb.db, config, requireRole, logger, shiftCreators, views),
      createViewAsRoutes({
        auth,
        db: db.db,
        adminDb: adminDb.db,
        requireRole,
        recentLogin: shared.recentLogin,
        shiftCreators,
      }),
      createInvitationLinkRoutes({
        auth,
        db: db.db,
        adminDb: adminDb.db,
        config,
        requireRole,
        recentLogin: shared.recentLogin,
        passwordBreaches,
        shiftCreators,
      }),
      createPasswordResetRoutes({
        auth,
        adminDb: adminDb.db,
        passwordBreaches,
      }),
      createClientErrorRoutes({ requireRole, reporter: errorReporter }),
      createOwnersRoutes({ adminDb: adminDb.db, requireRole, requireRecentLogin: shared.recentLogin }),
      createSecuritySettingsRoutes({
        auth,
        db: db.db,
        adminDb: adminDb.db,
        requireRole,
        requireRecentLogin: shared.recentLogin,
      }),
      ...conversations.routes,
      ...persona.routes,
      ...wireCreatorArchive(shared, {
        persona: persona.module,
        scheduling: scheduling.module,
        conversations: conversations.module,
      }),
      ...alerts.routes,
      fans.routes(
        agent.kycSlotsOf,
        fanAccess,
        // The order of the list of fans in euros: dollars at pay's last ECB rate, as the Dashboard ranks them.
        async (userId) => (await payroll.module.latestRate(userId, 'USD'))?.rateMicros ?? null,
        agent.personaLanguagesOf,
        persona.allCreatorIds,
      ),
      // « Doute sur son âge » from the copilot panel (Charles 06/12): the same right, by the extension's link.
      fans.module.extensionRoutes(extensionLinkUser, fanAccess),
      ...team.routes,
      ...scheduling.routes,
      ...scripts.routes,
      ...trends.routes,
      ...redirectLinks.routes,
      ...creatorLimits.routes,
      ...fanArrival.routes,
      ...fansOnline.routes,
      ...inbox.routes,
      ...screenUsage.routes,
      ...creatorMessages.routes,
      ...creatorQuestions.routes,
      creatorQuestions.module.extensionRoutes(extensionLinkUser),
      ...customOrders.routes,
      ...creatorTasks.routes,
      ...creatorWeek.routes,
      weeklyReview.module.routes,
      ...morningBrief.routes,
      ...fanSources.routes,
      creatorDecisions.routes,
      releases.module.routes,
      ...contentDrops.routes,
      ...vaultDescriptions.routes,
      ...contractors.routes,
      ...payroll.routes,
      ...invoicing.routes,
      ...accounting.routes,
      ...backups.routes,
      ...audit.routes,
      ...rewards.routes,
      ...aiUsage.routes,
      ...aiBudget.routes(llm),
      ...providers.routes,
      ...connectors.routes,
      ...supervision.routes,
      ...playground.routes,
      ...telegram.routes,
      ...publications.routes,
      ...notifications.routes,
      ...mcp.routes,
    ],
    tasks,
    readiness: sharedReadiness(() => checkReadiness(db.db, adminDb.db)),
    rateLimitStore: postgresRateLimitStore({ db: rateLimitDb.db, logger }),
    errorReporter,
    async shutdown() {
      modules.providers.stop();
      llmLog.stop();
      await jobs.close();
      await Promise.all([db.close(), adminDb.close(), rateLimitDb.close()]);
    },
  };
}
