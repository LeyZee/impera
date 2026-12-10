import type { AgentStopHolds, Clock, JobLogger, UnitOfWork } from '../../domain/ports';
import { AGENT_RESUME_REASON } from '../../domain/rules';
import { nextState } from '../../domain/state-machine';
import { endTakeover } from '../release';

/** Conversations handed back per run: a long outage stops many, the next minute takes the rest. */
const RESUME_BATCH = 200;

export interface ResumeStoppedDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly holds: AgentStopHolds;
  /** The start of the AI budget's current day, on the budget's own clock (`DEFAULT_LLM_CONFIG.dailyBudget`). */
  readonly budgetDayStart: (now: Date) => Date;
}

/**
 * `conversation.resume_stopped`, each minute (ADR 0195 § 2, Charles 10/12/2026 « Les deux »): a conversation the system
 * stopped (a guard, no model, the day's cap) that nobody took is handed back to Lyah once the agency's delay is past,
 * as a « Rendre la main » of the system; the alert « Lyah s'est arrêtée » already rang when she stopped. Nothing while
 * the owner has set no delay. Each conversation is its own transaction under its lock, where the whole condition is
 * read again: a person who took it meanwhile, a doubt on his age, a second stop for the same message of his, and
 * nothing is written. If he waits for an answer, `conversation.respond` runs as after any release, and her limits and
 * guards are read again there: nothing is skipped.
 */
export function createResumeStoppedJob({ uow, clock, holds, budgetDayStart }: ResumeStoppedDeps) {
  return async (logger: JobLogger): Promise<void> => {
    const delayMinutes = await holds.delayMinutes();
    if (delayMinutes === null) return;
    const now = clock.now();
    const due = { delayMinutes, budgetDayStart: budgetDayStart(now), now };
    let resumed = 0;
    for (const hold of await holds.list(due, RESUME_BATCH)) {
      try {
        const done = await uow.inTenant(hold.creatorId, async (tx) => {
          const conversation = await tx.conversations.lock(hold.conversationId);
          if (conversation === null || !(await tx.conversations.isAgentStopDue(conversation.id, due)))
            return false;
          if (nextState(conversation.state, 'release') === null) return false;
          await endTakeover(
            tx,
            conversation,
            { conversationId: conversation.id, reason: AGENT_RESUME_REASON },
            { actor: 'system', correlationId: `resume_stopped:${conversation.id}`, at: now },
          );
          return true;
        });
        if (done) resumed += 1;
      } catch (error) {
        // One conversation that fails never holds the others back; the next minute takes it again.
        logger.warn(
          { conversationId: hold.conversationId, err: error },
          'conversation.resume_stopped: a conversation failed',
        );
      }
    }
    if (resumed > 0) logger.info({ resumed }, 'conversation.resume_stopped: handed back to Lyah');
  };
}
