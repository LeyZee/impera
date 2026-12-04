import type { ConversationId, CreatorId, JobPayload } from '@impera/contracts';

import type { AgeWatch, Clock, JobLogger, UnitOfWork } from '../../domain/ports';
import { nextState } from '../../domain/state-machine';
import { expireOpenDrafts } from '../commands';
import { appendEvent } from '../journal';

/** What is read after a live message of his: the agent's window and more, his last bursts with her turns. */
const RECENT_WINDOW = 200;
/** A whole conversation, newest first: more than any conversation holds; one that does is said in the logs. */
const WHOLE_WINDOW = 50_000;
/** Conversations read per page of the sweep. */
const SWEEP_PAGE = 200;

const AGE_IN_DOUBT = 'Âge du fan en doute';

export interface CheckAgeDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly watch: AgeWatch;
}

/**
 * One conversation read by the age watch. Read first, in the creator's transaction; the watch then answers in code;
 * on a sign, the conversation is closed to the agent under its lock (open drafts expire, a human gets it when the
 * machine allows), and only then his age is put in doubt: a run cut between the two starts again from the read and
 * ends the same way. Once his age is in doubt the watch answers nothing: a human decides, and nothing is rung twice.
 */
async function checkOne(
  { uow, clock, watch }: CheckAgeDeps,
  target: { readonly creatorId: CreatorId; readonly conversationId: ConversationId },
  whole: boolean,
  correlationId: string,
  logger: JobLogger,
): Promise<boolean> {
  const limit = whole ? WHOLE_WINDOW : RECENT_WINDOW;
  const read = await uow.inTenant(target.creatorId, async (tx) => {
    const conversation = await tx.conversations.lock(target.conversationId);
    if (conversation === null) return null;
    // An archived creator's agent no longer works and nobody is told of her (ADR 0071).
    if ((await tx.gate.blockedReason(conversation)) === 'creator_archived') return null;
    return { fanId: conversation.fanId, messages: await tx.messages.forAgeWatch(conversation.id, limit) };
  });
  if (!read?.messages.some((message) => message.direction === 'inbound')) return false;
  if (whole && read.messages.length >= WHOLE_WINDOW)
    logger.warn({ conversationId: target.conversationId }, 'check_age: conversation longer than the window');
  const reading = await watch.signsIn(target.creatorId, read.fanId, read.messages);
  if (reading === null) return false;
  const at = clock.now();
  await uow.inTenant(target.creatorId, async (tx) => {
    let conversation = await tx.conversations.lock(target.conversationId);
    if (conversation === null) return;
    const meta = { actor: 'system' as const, correlationId, at };
    conversation = await expireOpenDrafts(tx, conversation, AGE_IN_DOUBT, meta);
    // A conversation a human already holds stays his: he reads the doubt on the fan's limits.
    if (nextState(conversation.state, 'handoff') === null) return;
    await appendEvent(
      tx,
      conversation,
      {
        type: 'handoff_requested',
        payload: {
          conversationId: conversation.id,
          cause: 'minor',
          detail: ['stored_messages', ...reading.signs, ...(reading.strong ? ['said_minor'] : [])],
        },
      },
      meta,
    );
  });
  await watch.dispute(target.creatorId, read.fanId, reading, target.conversationId, correlationId, at);
  return true;
}

/**
 * `conversation.check_age`: the safety net read over what is stored of his conversation, whoever answers him and
 * however his messages reached us (live, or a history read late). In code, at no cost; never his words in the logs.
 */
export function createCheckAgeJob(deps: CheckAgeDeps) {
  return async (payload: JobPayload<'conversation.check_age'>, logger: JobLogger): Promise<void> => {
    const { creatorId, conversationId, correlationId, whole } = payload;
    const held = await checkOne(deps, { creatorId, conversationId }, whole, correlationId, logger);
    if (held) logger.info({ conversationId }, 'check_age: age in doubt, read in stored messages');
  };
}

/**
 * `conversation.sweep_age`, once a day: every stored conversation read again by the age watch, so that what was stored
 * before a rule existed is read by it too. Creator by creator, each in its own transactions (no read across creators);
 * a conversation that fails never holds the others back, the next day takes it again.
 */
export function createSweepAgeJob(
  deps: CheckAgeDeps & { readonly everyCreator: () => Promise<readonly CreatorId[]> },
) {
  return async (logger: JobLogger): Promise<void> => {
    let read = 0;
    let held = 0;
    let failed = 0;
    for (const creatorId of await deps.everyCreator()) {
      let after: ConversationId | null = null;
      for (;;) {
        const from: ConversationId | null = after;
        const page: readonly ConversationId[] = await deps.uow.inTenant(creatorId, (tx) =>
          tx.conversations.idsAfter(from, SWEEP_PAGE),
        );
        for (const conversationId of page) {
          try {
            const target = { creatorId, conversationId };
            if (await checkOne(deps, target, true, `sweep_age:${conversationId}`, logger)) held += 1;
          } catch {
            failed += 1;
          }
          read += 1;
        }
        const last = page.at(-1);
        if (last === undefined || page.length < SWEEP_PAGE) break;
        after = last;
      }
    }
    if (failed > 0) logger.warn({ failed }, 'sweep_age: conversations that could not be read');
    logger.info({ read, held }, 'sweep_age: stored conversations read by the age watch');
  };
}
