import type { CreatorId, FanId, JobPayload, MessageId, UserId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createConversationCommands, type ConversationCommands } from './application/commands';
import { recordCopilotGesture } from './application/copilot';
import { createAfterSaleJob } from './application/jobs/after-sale';
import { createCheckAgeJob, createSweepAgeJob } from './application/jobs/check-age';
import { createFollowUpJob } from './application/jobs/follow-up';
import { createMeasureTimeWasterJob } from './application/jobs/measure-time-waster';
import { createNudgeJob } from './application/jobs/nudge';
import { createReadCardJob } from './application/jobs/read-card';
import { createRecordFactsJob } from './application/jobs/record-facts';
import { createReleaseAgeClearedJob } from './application/jobs/release-age-cleared';
import { createReleaseUnavailableJob } from './application/jobs/release-unavailable';
import { createReopenJob } from './application/jobs/reopen';
import { createRereadCardJob, createRereadCardsJob } from './application/jobs/reread-card';
import { createRespondJob } from './application/jobs/respond';
import { createResumeStoppedJob } from './application/jobs/resume-stopped';
import { createRoundJob } from './application/jobs/round';
import { createScriptAfterMediaJob } from './application/jobs/script-after-media';
import { createSendJob } from './application/jobs/send';
import { createWatchKeywordsJob } from './application/jobs/watch-keywords';
import { createWriteMemoryJob } from './application/jobs/write-memory';
import { createNudgeDecisions } from './application/nudge-decisions';
import { createConversationReads, type ConversationReads } from './application/reads';
import { cardReadPlan } from './domain/card-read-window';
import type {
  AgeWatch,
  AlertNames,
  BubbleGuard,
  CardReader,
  CardRereadRoom,
  Clock,
  DraftComposer,
  DraftVoice,
  FanDirectory,
  FollowUpPlan,
  JobLogger,
  KeywordWatch,
  MediaDescriptions,
  MemoryWriter,
  NudgeJudge,
  OutboundSender,
  ReplyHours,
  ScriptTextsPlan,
  TypingRhythm,
} from './domain/ports';
import { createDrizzleAgeClearedHolds } from './infra/db/age-cleared-holds';
import { createDrizzleAgentStopHolds } from './infra/db/agent-stop-holds';
import { createDrizzleAlertHistory } from './infra/db/alert-history';
import { createDrizzleAwayHolds } from './infra/db/away-holds';
import { createDrizzleCardRereadScan } from './infra/db/card-reread-scan';
import { createDrizzleCopilotReader } from './infra/db/copilot-reader';
import { createDrizzleCreatorSpaceReader } from './infra/db/creator-reader';
import { readDraftCorrections } from './infra/db/draft-corrections';
import { createDrizzleNudgeDecisions } from './infra/db/nudge-decisions';
import { createDrizzleConversationReader } from './infra/db/reader';
import { readTimeWasterMeasure, stopTimeWasterRule } from './infra/db/time-waster-measure';
import { createDrizzleUnitOfWork, type CustomOrderStorePort } from './infra/db/unit-of-work';
import { createAlertHistoryRoutes } from './infra/http/alert-history-routes';
import { createCopilotRoutes, type CopilotRouteDeps } from './infra/http/copilot-routes';
import { createCreatorSpaceRoutes } from './infra/http/creator-routes';
import { createDraftCorrectionsRoutes } from './infra/http/draft-corrections-routes';
import { createNudgeDecisionsRoutes } from './infra/http/nudge-decisions-routes';
import { createConversationRoutes, type RequireRole } from './infra/http/routes';
import { createTimeWasterMeasureRoutes } from './infra/http/time-waster-routes';

export { ROUND_MINUTE } from './application/nudge-decisions';
export { SendRefused } from './domain/errors';
export { cardReadBatches, type CardReadRow } from './domain/card-read-window';
export { MAX_SEND_ATTEMPTS } from './domain/state-machine';
export {
  scriptBuyersForJob,
  scriptRunGoingOn,
  scriptRunsForTeam,
  scriptStepsRunWith,
} from './infra/db/script-runs';
export { wishFansForTeam } from './infra/db/wish-fans';
export { conversationReadsForShifts } from './infra/db/shift-activity-reads';
export { offersForReview, reviewExcerpts } from './infra/db/review-reads';
export { ppvSendsForPay } from './infra/db/pay-reads';
export { unpaidPpvsForRelaunch } from './infra/db/relaunch-reads';
export type {
  AgeWatch,
  BubbleGuard,
  CardReader,
  Clock,
  DraftComposer,
  FollowUpContext,
  FollowUpPlan,
  GuardReadContext,
  KeywordWatch,
  MemoryWriter,
  NudgeJudge,
  OutboundSender,
} from './domain/ports';

/** Public entry point of the `conversations` module (ADR 0002). Other modules import this file only. */
export interface ConversationsModule extends ConversationCommands {
  readonly name: 'conversations';
  /** Mounted under `/v1` by the server. */
  readonly routes: FastifyPluginAsyncZod;
  /**
   * The inbox reads with their access rule (ADR 0026 § 1), bounded by the viewer's creators: what the routes serve, and
   * what an agent access will read through the MCP server, never more than the person it acts for.
   */
  readonly reads: ConversationReads;
  /**
   * Whether that account holds a conversation of this fan, routed to it or taken over by it (ADR 0024, ADR 0025): the
   * `fans` routes let the member who holds it read the fan's limits and what is left to learn, never write them
   * (recette 05/11 CHAT-03).
   */
  isFanHeldBy(creatorId: CreatorId, fanId: FanId, userId: UserId): Promise<boolean>;
  /**
   * A chatter's read of a fan's sheet on its own, in the audit log with the opening of the fan's conversation (ADR
   * 0025): the `fans` routes call it before they read for anyone who does not read the whole creator.
   */
  traceFanOpening(
    creatorId: CreatorId,
    fanId: FanId,
    trace: { readonly userId: UserId; readonly ip: string; readonly via: 'flags' | 'kyc' | 'card' },
  ): Promise<void>;
  /**
   * The text of those of these messages the fan sent (ADR 0085 § 5): the `fans` routes quote the sentence a value of
   * his card was read in. Read under her tenant; anything else is left out.
   */
  fanMessageTexts(
    creatorId: CreatorId,
    fanId: FanId,
    messageIds: readonly MessageId[],
  ): Promise<ReadonlyMap<string, string>>;
  /** Handlers of the module's jobs; the composition root registers them with Graphile Worker. */
  readonly jobs: {
    respond(payload: JobPayload<'conversation.respond'>, logger: JobLogger): Promise<void>;
    send(payload: JobPayload<'conversation.send'>, logger: JobLogger, attempt: number): Promise<void>;
    recordFacts(payload: JobPayload<'conversation.record_facts'>, logger: JobLogger): Promise<void>;
    /** `fans.read_card` (ADR 0085 § 7): his new messages read for his card, whoever answers him. */
    readCard(payload: JobPayload<'fans.read_card'>, logger: JobLogger): Promise<void>;
    /** `fans.reread_cards`, each month (avenant du 24/12): the active conversations' re-read enqueued. */
    rereadCards(payload: JobPayload<'fans.reread_cards'>, logger: JobLogger): Promise<void>;
    /** `fans.reread_card`: a batch of one conversation's monthly re-read, within the day's room. */
    rereadCard(payload: JobPayload<'fans.reread_card'>, logger: JobLogger): Promise<void>;
    /** `fans.refresh_summary` (ADR 0198 § 2): her memory of an evening with him, once the conversation is quiet. */
    writeMemory(payload: JobPayload<'fans.refresh_summary'>, logger: JobLogger): Promise<void>;
    /** `conversation.watch_keywords`: her alert words read in what he wrote while the agent does not answer him. */
    watchKeywords(payload: JobPayload<'conversation.watch_keywords'>, logger: JobLogger): Promise<void>;
    /** `conversation.check_age`: the safety net read over his stored messages, whoever answers him. */
    checkAge(payload: JobPayload<'conversation.check_age'>, logger: JobLogger): Promise<void>;
    /** Once a day: every stored conversation read again by the age watch. */
    sweepAge(logger: JobLogger): Promise<void>;
    /** Once a day: each time-waster rule measured against its control group, stopped if it loses fans (ADR 0135 § E). */
    measureTimeWaster(logger: JobLogger): Promise<void>;
    followUp(payload: JobPayload<'conversation.follow_up'>, logger: JobLogger): Promise<void>;
    /** `conversation.after_sale` (ADR 0156 § 2): a step he bought or a tip wakes his conversation for her word after it. */
    afterSale(payload: JobPayload<'conversation.after_sale'>, logger: JobLogger): Promise<void>;
    /** `conversation.script_after_media` (ADR 0112 § 9 bis): « juste après », or the one nudge of a paid step. */
    scriptAfterMedia(
      payload: JobPayload<'conversation.script_after_media'>,
      logger: JobLogger,
    ): Promise<void>;
    reopen(payload: JobPayload<'conversation.reopen'>, logger: JobLogger): Promise<void>;
    /** `conversation.settle_placed` (ADR 0086 § 5): a draft placed from the copilot panel, decided by what left. */
    settlePlaced(payload: JobPayload<'conversation.settle_placed'>): Promise<void>;
    /** Each minute: what members who are no longer `active` still held is handed back (EQ-13). */
    releaseUnavailable(logger: JobLogger): Promise<void>;
    /** Each minute: a conversation held for his age, his age confirmed since, goes back to the agent (ADR 0178 § 3). */
    releaseAgeCleared(logger: JobLogger): Promise<void>;
    /** Each minute: a stop of Lyah nobody took goes back to her after the agency's delay (ADR 0195 § 2). */
    resumeStopped(logger: JobLogger): Promise<void>;
    /** Each hour (ADR 0208): the fans still waiting answered, payers first; none left, whom she may write to first. */
    round(logger: JobLogger): Promise<void>;
    /** `conversation.nudge` (ADR 0208 § 4): one fan judged by Lyah, then written to as a draft, or put off. */
    nudge(payload: JobPayload<'conversation.nudge'>, logger: JobLogger): Promise<void>;
  };
}

export interface ConversationsDeps {
  /** Application role (RLS). */
  readonly db: Database;
  /** Owner role: read across creators which conversations members who are away still hold (EQ-13). */
  readonly adminDb: Database;
  readonly fans: FanDirectory;
  /** Implemented by the `connectors` module (P0-06). */
  readonly sender: OutboundSender;
  readonly requireRole: RequireRole;
  /** `requireRecentLogin` (ADR 0016): recording a blind test needs a sign-in under 10 minutes. */
  readonly recentLogin: preValidationAsyncHookHandler;
  /** The voice version the server writes with now (prompt and model): what Automatique is proved on (ADR 0019). */
  readonly voice: DraftVoice;
  /** The agent's hard guards (`AgentBubbleGuard`), read again on every approval (revue 09, G5). */
  readonly guard: BubbleGuard;
  /** The engine (agent module's adapter); without it drafts stay empty for the operator to write. */
  readonly composer?: DraftComposer;
  /** His card read in his messages (ADR 0085 § 7, agent module's adapter); without it, the card waits for a chatter. */
  readonly cardReader?: CardReader;
  /**
   * Whether the day's AI spend leaves room for the monthly re-read of the cards (amendement du 21/11); without it,
   * the re-read never spends.
   */
  readonly cardRereadRoom?: CardRereadRoom;
  /**
   * The full reading of the fan cards (`FAN_CARD_FULL_READ`, ADR 0085 § 7, amendement du 21/11): whole history, chained
   * reads, caught-up history, monthly re-read. Absent or false, the reading runs as before and spends nothing more.
   */
  readonly fanCardFullRead?: boolean;
  /** Her memory of an evening with him (ADR 0198 § 2, agent module's adapter); without it, nothing is remembered. */
  readonly memoryWriter?: MemoryWriter;
  /** Whether she writes to a fan first (ADR 0208 § 4, agent module's adapter); without it, she never does. */
  readonly nudgeJudge?: NudgeJudge;
  /**
   * Her memory of each fan (`FAN_MEMORY`, ADR 0198 § 8): his evenings remembered, and what she remembers read before
   * she answers. Absent or false, nothing is written and nothing is read.
   */
  readonly fanMemory?: boolean;
  /**
   * Her alert words read while the agent does not answer him (agent module's adapter); without it, they are read only
   * in the agent's own turn.
   */
  readonly keywordWatch?: KeywordWatch;
  /** The safety net read over his stored messages; without it, his age is read in the agent's turn only. */
  readonly ageWatch?: AgeWatch;
  /** Every creator that is not archived: what the daily age sweep goes through, each in her own transactions. */
  readonly everyCreator?: () => Promise<readonly CreatorId[]>;
  /** Her follow-up delays (P3-10, agent module's adapter); without it, no follow-up is scheduled. */
  readonly followUps?: FollowUpPlan;
  /** Her typing rhythm between bubbles (agent module's adapter); without it, her bubbles leave one after the other. */
  readonly typing?: TypingRhythm;
  /** Her hours (P3-14, `persona`); without them she is always open and quiet from 23:00 to 9:00, as before. */
  readonly replyHours?: ReplyHours;
  /** How her answer job waits: she writes during the usual wait; without it, the engine's answer is written at once. */
  readonly answerAhead?: (ms: number) => Promise<void>;
  /**
   * Her switch of the agency's texts and the delays of the messages after a step's media (ADR 0112 § 9 bis,
   * `persona`); without it, none is queued.
   */
  readonly scriptTexts?: ScriptTextsPlan;
  /** Her own alerts' names (P4-01, `alerts` module's adapter); without them the history says « Alerte personnalisée ». */
  readonly alertNames?: AlertNames;
  /** What her media show (SUIVI-26, `media` module's adapter); without it, Suivi shows a media's kind only. */
  readonly mediaDescriptions?: MediaDescriptions;
  /**
   * The copilot panel's doors (ADR 0086): the person an extension link names, every creator the owner's panel looks
   * in, and the read of a conversation none of them holds yet. Without them, `/v1/copilot` is not mounted.
   */
  readonly copilot?: Pick<CopilotRouteDeps, 'linkUser' | 'allCreatorIds' | 'askRead'>;
  /**
   * His custom order kept by the `custom-orders` module (ADR 0159 § A.2), in the turn's transactions; without it, the
   * agent answers a custom request as before (ADR 0090 § A).
   */
  readonly customOrders?: CustomOrderStorePort;
  readonly clock?: Clock;
  /**
   * The start of the AI budget's current day, on the budget's clock (ADR 0195 § 2): a stop for the cap comes back to
   * Lyah only once that day is over. Absent, a stop for the cap never comes back on its own.
   */
  readonly budgetDayStart?: (now: Date) => Date;
}

const noAlertNames: AlertNames = { ofCreator: () => Promise.resolve(new Map()) };

const noMediaDescriptions: MediaDescriptions = { of: () => Promise.resolve(new Map()) };

const systemClock: Clock = { now: () => new Date() };

export function createConversationsModule(deps: ConversationsDeps): ConversationsModule {
  const uow = createDrizzleUnitOfWork(deps.db, {
    ...(deps.customOrders !== undefined && { customOrders: deps.customOrders }),
  });
  const clock = deps.clock ?? systemClock;
  const cardRead = cardReadPlan(deps.fanCardFullRead === true);
  const commands = createConversationCommands({
    uow,
    clock,
    fans: deps.fans,
    voice: deps.voice,
    guard: deps.guard,
    cardRead,
    fanMemory: deps.fanMemory === true,
  });
  const reader = createDrizzleConversationReader(
    deps.db,
    clock,
    deps.mediaDescriptions ?? noMediaDescriptions,
  );
  return {
    name: 'conversations',
    ...commands,
    reads: createConversationReads(reader),
    isFanHeldBy: (creatorId, fanId, userId) => reader.isFanHeldBy(creatorId, fanId, userId),
    traceFanOpening: (creatorId, fanId, trace) => reader.traceFanOpening(creatorId, fanId, trace),
    fanMessageTexts: (creatorId, fanId, messageIds) => reader.fanMessageTexts(creatorId, fanId, messageIds),
    routes: async (app, options) => {
      await createConversationRoutes(reader, commands, {
        requireRole: deps.requireRole,
        recentLogin: deps.recentLogin,
        place: (gesture) => recordCopilotGesture({ uow, clock, commands }, gesture),
      })(app, options);
      await createAlertHistoryRoutes(
        createDrizzleAlertHistory(deps.db),
        deps.alertNames ?? noAlertNames,
        deps.requireRole,
      )(app, options);
      await createTimeWasterMeasureRoutes(
        (creatorId) => readTimeWasterMeasure(deps.db, creatorId),
        deps.requireRole,
        clock,
      )(app, options);
      await createNudgeDecisionsRoutes(
        createNudgeDecisions({
          reader: createDrizzleNudgeDecisions(deps.db),
          clock,
          ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
        }),
        deps.requireRole,
      )(app, options);
      await createDraftCorrectionsRoutes(
        (creatorId, since) => readDraftCorrections(deps.db, creatorId, since),
        deps.requireRole,
        clock,
      )(app, options);
      if (deps.copilot !== undefined)
        await createCopilotRoutes({
          ...deps.copilot,
          reader: createDrizzleCopilotReader(deps.db, undefined, deps.customOrders?.paidCamsFor),
          gestures: { uow, clock, commands },
          requireRole: deps.requireRole,
        })(app, options);
      await createCreatorSpaceRoutes(
        createDrizzleCreatorSpaceReader(deps.db, deps.mediaDescriptions ?? noMediaDescriptions),
        deps.requireRole,
        clock,
      )(app, options);
    },
    jobs: {
      respond: createRespondJob({
        uow,
        clock,
        voice: deps.voice,
        fans: deps.fans,
        fanMemory: deps.fanMemory === true,
        ...(deps.composer === undefined ? {} : { composer: deps.composer }),
        ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
        ...(deps.answerAhead === undefined ? {} : { wait: deps.answerAhead }),
      }),
      send: createSendJob({
        uow,
        clock,
        sender: deps.sender,
        ...(deps.followUps === undefined ? {} : { followUps: deps.followUps }),
        ...(deps.typing === undefined ? {} : { typing: deps.typing }),
        ...(deps.scriptTexts === undefined ? {} : { scriptTexts: deps.scriptTexts }),
      }),
      recordFacts: createRecordFactsJob({ uow, clock, fans: deps.fans }),
      readCard:
        deps.cardReader === undefined
          ? (_payload, logger) => {
              logger.info({}, 'read_card: no reader, the card waits for a chatter');
              return Promise.resolve();
            }
          : createReadCardJob({ uow, clock, fans: deps.fans, reader: deps.cardReader, plan: cardRead }),
      rereadCards: createRereadCardsJob({
        uow,
        clock,
        scan: createDrizzleCardRereadScan(deps.adminDb),
        monthly: cardRead.monthly,
      }),
      rereadCard:
        deps.cardReader === undefined
          ? (_payload, logger) => {
              logger.info({}, 'reread_card: no reader');
              return Promise.resolve();
            }
          : createRereadCardJob({
              uow,
              clock,
              fans: deps.fans,
              reader: deps.cardReader,
              room: deps.cardRereadRoom ?? (() => false),
              monthly: cardRead.monthly,
            }),
      writeMemory:
        deps.memoryWriter === undefined
          ? (_payload, logger) => {
              logger.info({}, 'write_memory: no writer, nothing is remembered');
              return Promise.resolve();
            }
          : createWriteMemoryJob({
              uow,
              clock,
              fans: deps.fans,
              writer: deps.memoryWriter,
              on: deps.fanMemory === true,
            }),
      watchKeywords:
        deps.keywordWatch === undefined
          ? (_payload, logger) => {
              logger.info({}, 'watch_keywords: no watch, her words are read in the agent turn only');
              return Promise.resolve();
            }
          : createWatchKeywordsJob({ uow, clock, watch: deps.keywordWatch }),
      checkAge:
        deps.ageWatch === undefined
          ? () => Promise.resolve()
          : createCheckAgeJob({ uow, clock, watch: deps.ageWatch }),
      sweepAge:
        deps.ageWatch === undefined || deps.everyCreator === undefined
          ? () => Promise.resolve()
          : createSweepAgeJob({ uow, clock, watch: deps.ageWatch, everyCreator: deps.everyCreator }),
      measureTimeWaster:
        deps.everyCreator === undefined
          ? () => Promise.resolve()
          : createMeasureTimeWasterJob({
              clock,
              everyCreator: deps.everyCreator,
              read: (creatorId) => readTimeWasterMeasure(deps.db, creatorId),
              stop: (creatorId, at) => stopTimeWasterRule(deps.db, creatorId, at),
            }),
      followUp: createFollowUpJob({
        uow,
        clock,
        fans: deps.fans,
        fanMemory: deps.fanMemory === true,
        ...(deps.composer === undefined ? {} : { composer: deps.composer }),
        ...(deps.followUps === undefined ? {} : { followUps: deps.followUps }),
        ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
      }),
      afterSale: createAfterSaleJob({
        uow,
        clock,
        fans: deps.fans,
        ...(deps.composer === undefined ? {} : { composer: deps.composer }),
        ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
      }),
      scriptAfterMedia: createScriptAfterMediaJob({
        uow,
        clock,
        fans: deps.fans,
        ...(deps.composer === undefined ? {} : { composer: deps.composer }),
        ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
      }),
      reopen: createReopenJob({ uow, clock }),
      settlePlaced: (payload) => commands.settlePlacedDraft(payload),
      releaseUnavailable: createReleaseUnavailableJob({
        uow,
        clock,
        holds: createDrizzleAwayHolds(deps.adminDb),
      }),
      releaseAgeCleared: createReleaseAgeClearedJob({
        uow,
        clock,
        holds: createDrizzleAgeClearedHolds(deps.adminDb),
      }),
      resumeStopped: createResumeStoppedJob({
        uow,
        clock,
        holds: createDrizzleAgentStopHolds(deps.adminDb),
        budgetDayStart: deps.budgetDayStart ?? (() => new Date(0)),
      }),
      round: createRoundJob({
        uow,
        clock,
        everyCreator: deps.everyCreator ?? (() => Promise.resolve([])),
        judges: deps.nudgeJudge !== undefined && deps.composer !== undefined,
        ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
        ...(deps.followUps === undefined ? {} : { followUps: deps.followUps }),
        ...(deps.cardRereadRoom === undefined ? {} : { room: deps.cardRereadRoom }),
      }),
      nudge:
        deps.nudgeJudge === undefined || deps.composer === undefined
          ? (_payload, logger) => {
              logger.info({}, 'nudge: no judge, she never writes first');
              return Promise.resolve();
            }
          : createNudgeJob({
              uow,
              clock,
              fans: deps.fans,
              fanMemory: deps.fanMemory === true,
              judge: deps.nudgeJudge,
              composer: deps.composer,
              room: deps.cardRereadRoom ?? (() => false),
              ...(deps.replyHours === undefined ? {} : { replyHours: deps.replyHours }),
              ...(deps.followUps === undefined ? {} : { followUps: deps.followUps }),
            }),
    },
  };
}
