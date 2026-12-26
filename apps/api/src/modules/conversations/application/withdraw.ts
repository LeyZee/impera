import type { ConversationId, CreatorId, MessageId, UserId, WithdrawResult } from '@impera/contracts';

import { MessageNotFound, WithdrawConflict } from '../domain/errors';
import type { Clock, Conversation, EventMeta, Transaction, UnitOfWork, Withdraw } from '../domain/ports';

import { appendEvent, lockConversation } from './journal';

interface MessageCommand {
  readonly creatorId: CreatorId;
  readonly conversationId: ConversationId;
  readonly messageId: MessageId;
  readonly userId: UserId;
  readonly correlationId: string;
}

/** Her messages taken back from the platform by a person (ADR 0213 § 25); their words stay readable here. */
export interface Withdrawals {
  ask(input: MessageCommand): Promise<WithdrawResult['outcome']>;
  /** What the person saw on the platform of a message nobody could tell about. */
  settle(input: MessageCommand & { readonly gone: boolean }): Promise<void>;
}

export function createWithdrawals({
  uow,
  clock,
  withdraw,
}: {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  /** Absent while sending with the key is off: nothing is asked. */
  readonly withdraw?: Withdraw;
}): Withdrawals {
  const metaOf = (input: MessageCommand): EventMeta => ({
    actor: `human:${input.userId}`,
    correlationId: input.correlationId,
    at: clock.now(),
  });

  async function lockMessage(tx: Transaction, input: MessageCommand) {
    const conversation = await lockConversation(tx, input.conversationId);
    const message = await tx.messages.find(input.messageId);
    if (message?.conversationId !== conversation.id) throw new MessageNotFound();
    return { conversation, message };
  }
  type Locked = Awaited<ReturnType<typeof lockMessage>>;

  async function gone(tx: Transaction, { conversation, message }: Locked, input: MessageCommand) {
    const meta = metaOf(input);
    await tx.messages.setWithdrawal(message.id, { state: 'withdrawn', at: meta.at, by: input.userId });
    const last = await tx.messages.lastOutboundAt(conversation.id);
    const now = await appendEvent(
      tx,
      conversation,
      {
        type: 'message_withdrawn',
        payload: {
          conversationId: conversation.id,
          messageId: message.id,
          lastOutboundAt: last?.toISOString() ?? null,
        },
      },
      meta,
    );
    await endItsScript(tx, now, message, meta);
  }

  /** He can no longer buy the step: her script stops there, she neither waits for it nor speaks of it again. */
  async function endItsScript(
    tx: Transaction,
    conversation: Conversation,
    message: Locked['message'],
    meta: EventMeta,
  ): Promise<void> {
    if (message.priceMinor === null || message.draftId === null) return;
    const step = (await tx.drafts.lock(message.draftId))?.scriptStep ?? null;
    const stored = await tx.scriptRuns.latest(conversation.id);
    if (step === null || stored?.run.status !== 'open' || stored.run.scriptRef !== step.scriptRef) return;
    if (stored.run.steps.at(-1)?.stepIndex !== step.stepIndex) return;
    const run = { ...stored.run, status: 'closed_by_human' as const, endedAt: meta.at };
    if (await tx.scriptRuns.save({ id: stored.id, run }))
      await appendEvent(
        tx,
        conversation,
        { type: 'script_ended', payload: { scriptRunId: stored.id } },
        meta,
      );
  }

  return {
    async ask(input) {
      if (withdraw === undefined) throw new WithdrawConflict('no_key');
      // Written before the platform is asked: whatever happens then, someone is told to look.
      const { conversation, message } = await uow.inTenant(input.creatorId, async (tx) => {
        const locked = await lockMessage(tx, input);
        if (locked.message.direction === 'inbound') throw new WithdrawConflict('his');
        if (locked.message.isPaid) throw new WithdrawConflict('bought');
        if (locked.message.withdrawal !== null) throw new WithdrawConflict('already_asked');
        const at = clock.now();
        await tx.messages.setWithdrawal(input.messageId, { state: 'asked', at, by: input.userId });
        await tx.audit.record({
          userId: input.userId,
          action: 'conversation.withdraw_message',
          entityId: input.conversationId,
          details: { messageId: input.messageId, correlationId: input.correlationId },
        });
        return locked;
      });
      const outcome = await withdraw(conversation, message.platformMessageId);
      if (outcome === 'unknown') return outcome;
      await uow.inTenant(input.creatorId, async (tx) => {
        const locked = await lockMessage(tx, input);
        // Someone who looked there meanwhile already said.
        if (locked.message.withdrawal !== 'asked') return;
        if (outcome === 'withdrawn') await gone(tx, locked, input);
        else await tx.messages.setWithdrawal(input.messageId, null);
      });
      if (outcome === null) throw new WithdrawConflict('no_key');
      return outcome;
    },

    settle: (input) =>
      uow.inTenant(input.creatorId, async (tx) => {
        const locked = await lockMessage(tx, input);
        if (locked.message.withdrawal !== 'asked') throw new WithdrawConflict('not_asked');
        if (input.gone) await gone(tx, locked, input);
        else await tx.messages.setWithdrawal(input.messageId, null);
      }),
  };
}
