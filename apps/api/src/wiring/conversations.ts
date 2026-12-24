import { JOB_PAYLOADS } from '@impera/contracts';
import { DEFAULT_LLM_CONFIG, startOfLocalDay } from '@impera/llm';

import { defineTask } from '../jobs';
import { bubbleDelays } from '../modules/agent';
import type { ConnectorsModule } from '../modules/connectors';
import {
  createConversationsModule,
  type ConversationsDeps,
  type ConversationsModule,
} from '../modules/conversations';
import type { CustomOrdersModule } from '../modules/custom-orders';
import type { FansModule } from '../modules/fans';
import type { PersonaModule } from '../modules/persona';

import type { WiredAgent } from './agent';
import type { WiredAlerts } from './alerts';
import type { WiredMedia } from './media';
import type { Routes, Shared, TasksNamed, TasksOf } from './shared';

export interface WiredConversations {
  readonly module: ConversationsModule;
  /**
   * `fans.read_card` too: the conversation holds his messages and how far they were read (ADR 0085 § 7); and
   * `fans.refresh_summary`, her memory of an evening read in the same messages (ADR 0198 § 2).
   */
  readonly tasks: TasksOf<'conversation'> &
    TasksNamed<'fans.read_card' | 'fans.reread_cards' | 'fans.reread_card' | 'fans.refresh_summary'>;
  readonly routes: readonly Routes[];
}

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function wireConversations(
  shared: Shared,
  deps: {
    readonly fans: FansModule;
    readonly connectors: ConnectorsModule;
    readonly persona: PersonaModule;
    readonly alerts: WiredAlerts['module'];
    readonly agent: WiredAgent;
    readonly media: WiredMedia;
    /** She writes during the usual wait after his message; a test's fixed answers are written at once. */
    readonly answersAhead: boolean;
    /** His custom orders, kept for the agent's turn (ADR 0159 § A). */
    readonly customOrders: CustomOrdersModule;
    /** The copilot panel's doors (ADR 0086): the person an extension link names, every creator for the owner. */
    readonly copilot: NonNullable<ConversationsDeps['copilot']>;
    /** The day's room for the monthly re-read of the fan cards (ADR 0085 § 7, amendement du 21/11). */
    readonly cardRereadRoom: NonNullable<ConversationsDeps['cardRereadRoom']>;
  },
): WiredConversations {
  const { db, adminDb, logger, requireRole, recentLogin } = shared;
  const { agent, persona, alerts } = deps;
  const module = createConversationsModule({
    db,
    adminDb,
    fans: deps.fans,
    sender: deps.connectors.outboundSender,
    requireRole,
    recentLogin,
    voice: agent.activeVoice,
    guard: agent.guard,
    composer: agent.composer,
    cardReader: agent.cardReader,
    cardRereadRoom: deps.cardRereadRoom,
    fanCardFullRead: shared.config.FAN_CARD_FULL_READ === 'on',
    memoryWriter: agent.memoryWriter,
    nudgeJudge: agent.nudgeJudge,
    fanMemory: shared.config.FAN_MEMORY === 'on',
    budgetDayStart: (now) => startOfLocalDay(now, DEFAULT_LLM_CONFIG.dailyBudget.timeZone),
    keywordWatch: agent.keywordWatch,
    ageWatch: agent.ageWatch,
    everyCreator: async () => (await persona.creators.unarchived('all')).map((creator) => creator.id),
    ...(agent.followUps !== undefined && { followUps: agent.followUps }),
    typing: { delaysMs: bubbleDelays, wait: pause },
    ...(deps.answersAhead && { answerAhead: pause }),
    replyHours: {
      of: async (creatorId) => {
        const view = await persona.creators.agentHours(creatorId);
        if (view?.invalidStored === true)
          logger.warn({ creatorId }, 'agent hours: stored setting unreadable, defaults used');
        if (view === null) return null;
        // Her dated exceptions (ADR 0148 § 3), from her today on: a date that has one follows its ranges alone.
        const dated = await persona.agentHourExceptions.list(creatorId);
        return { hours: view.hours, timeZone: view.timeZone, exceptions: dated?.exceptions ?? [] };
      },
    },
    // Her switch of the agency's texts and the delays after a step's media (ADR 0112 § 9 bis), the owner's.
    scriptTexts: { of: (creatorId) => persona.creators.scriptTexts(creatorId) },
    alertNames: { ofCreator: (creatorId) => alerts.store.names(creatorId) },
    mediaDescriptions: deps.media.descriptions,
    copilot: deps.copilot,
    customOrders: deps.customOrders.orders,
  });
  return {
    module,
    tasks: {
      'conversation.respond': defineTask(
        'conversation.respond',
        JOB_PAYLOADS['conversation.respond'],
        logger,
        (payload, context) => module.jobs.respond(payload, context.logger),
      ),
      'conversation.send': defineTask(
        'conversation.send',
        JOB_PAYLOADS['conversation.send'],
        logger,
        (payload, context) => module.jobs.send(payload, context.logger, context.attempt),
      ),
      'conversation.follow_up': defineTask(
        'conversation.follow_up',
        JOB_PAYLOADS['conversation.follow_up'],
        logger,
        (payload, context) => module.jobs.followUp(payload, context.logger),
      ),
      'conversation.after_sale': defineTask(
        'conversation.after_sale',
        JOB_PAYLOADS['conversation.after_sale'],
        logger,
        (payload, context) => module.jobs.afterSale(payload, context.logger),
      ),
      'conversation.script_after_media': defineTask(
        'conversation.script_after_media',
        JOB_PAYLOADS['conversation.script_after_media'],
        logger,
        (payload, context) => module.jobs.scriptAfterMedia(payload, context.logger),
      ),
      'conversation.record_facts': defineTask(
        'conversation.record_facts',
        JOB_PAYLOADS['conversation.record_facts'],
        logger,
        (payload, context) => module.jobs.recordFacts(payload, context.logger),
      ),
      'fans.read_card': defineTask(
        'fans.read_card',
        JOB_PAYLOADS['fans.read_card'],
        logger,
        (payload, context) => module.jobs.readCard(payload, context.logger),
      ),
      'fans.reread_cards': defineTask(
        'fans.reread_cards',
        JOB_PAYLOADS['fans.reread_cards'],
        logger,
        (payload, context) => module.jobs.rereadCards(payload, context.logger),
      ),
      'fans.reread_card': defineTask(
        'fans.reread_card',
        JOB_PAYLOADS['fans.reread_card'],
        logger,
        (payload, context) => module.jobs.rereadCard(payload, context.logger),
      ),
      'fans.refresh_summary': defineTask(
        'fans.refresh_summary',
        JOB_PAYLOADS['fans.refresh_summary'],
        logger,
        (payload, context) => module.jobs.writeMemory(payload, context.logger),
      ),
      'conversation.watch_keywords': defineTask(
        'conversation.watch_keywords',
        JOB_PAYLOADS['conversation.watch_keywords'],
        logger,
        (payload, context) => module.jobs.watchKeywords(payload, context.logger),
      ),
      'conversation.check_age': defineTask(
        'conversation.check_age',
        JOB_PAYLOADS['conversation.check_age'],
        logger,
        (payload, context) => module.jobs.checkAge(payload, context.logger),
      ),
      'conversation.sweep_age': defineTask(
        'conversation.sweep_age',
        JOB_PAYLOADS['conversation.sweep_age'],
        logger,
        (_payload, context) => module.jobs.sweepAge(context.logger),
      ),
      'conversation.measure_time_waster': defineTask(
        'conversation.measure_time_waster',
        JOB_PAYLOADS['conversation.measure_time_waster'],
        logger,
        (_payload, context) => module.jobs.measureTimeWaster(context.logger),
      ),
      'conversation.reopen': defineTask(
        'conversation.reopen',
        JOB_PAYLOADS['conversation.reopen'],
        logger,
        (payload, context) => module.jobs.reopen(payload, context.logger),
      ),
      'conversation.settle_placed': defineTask(
        'conversation.settle_placed',
        JOB_PAYLOADS['conversation.settle_placed'],
        logger,
        (payload) => module.jobs.settlePlaced(payload),
      ),
      'conversation.release_unavailable': defineTask(
        'conversation.release_unavailable',
        JOB_PAYLOADS['conversation.release_unavailable'],
        logger,
        (_payload, context) => module.jobs.releaseUnavailable(context.logger),
      ),
      'conversation.release_age_cleared': defineTask(
        'conversation.release_age_cleared',
        JOB_PAYLOADS['conversation.release_age_cleared'],
        logger,
        (_payload, context) => module.jobs.releaseAgeCleared(context.logger),
      ),
      'conversation.resume_stopped': defineTask(
        'conversation.resume_stopped',
        JOB_PAYLOADS['conversation.resume_stopped'],
        logger,
        (_payload, context) => module.jobs.resumeStopped(context.logger),
      ),
      'conversation.round': defineTask(
        'conversation.round',
        JOB_PAYLOADS['conversation.round'],
        logger,
        (_payload, context) => module.jobs.round(context.logger),
      ),
      'conversation.nudge': defineTask(
        'conversation.nudge',
        JOB_PAYLOADS['conversation.nudge'],
        logger,
        (payload, context) => module.jobs.nudge(payload, context.logger),
      ),
    },
    routes: [module.routes],
  };
}
