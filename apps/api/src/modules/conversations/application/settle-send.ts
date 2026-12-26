import type { ConversationId, CreatorId, DraftId, UserId } from '@impera/contracts';

import { SendSettledConflict } from '../domain/errors';
import type { Clock, Conversation, EventMeta, Transaction, UnitOfWork } from '../domain/ports';

import { appendEvent, lockConversation } from './journal';

/** « Il est parti » or « Il n'est pas parti », said by whoever looked on the platform, once. */
export type SettleSend = (input: {
  readonly creatorId: CreatorId;
  readonly conversationId: ConversationId;
  readonly draftId: DraftId;
  readonly userId: UserId;
  readonly correlationId: string;
  readonly left: boolean;
}) => Promise<void>;

export function createSettleSend({
  uow,
  clock,
}: {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
}): SettleSend {
  return (input) =>
    uow.inTenant(input.creatorId, async (tx) => {
      const conversation = await lockConversation(tx, input.conversationId);
      const unsure = await tx.events.unsureSend(conversation.id);
      if (unsure?.draftId !== input.draftId) throw new SendSettledConflict();
      await settle(tx, conversation, unsure, input.left, {
        actor: `human:${input.userId}`,
        correlationId: input.correlationId,
        at: clock.now(),
      });
    });
}

const settle = (
  tx: Transaction,
  conversation: Conversation,
  send: { readonly draftId: DraftId; readonly at: Date },
  left: boolean,
  meta: EventMeta,
): Promise<Conversation> =>
  appendEvent(
    tx,
    conversation,
    {
      type: 'send_settled',
      payload: {
        conversationId: conversation.id,
        draftId: send.draftId,
        left,
        sentAt: send.at.toISOString(),
      },
    },
    meta,
  );

/** The message nobody could tell about, read on the platform since: it left, and no one has to look any more. */
export async function settleIfRead(
  tx: Transaction,
  conversation: Conversation,
  text: string,
  meta: EventMeta,
): Promise<Conversation> {
  if (conversation.state !== 'error' || text.trim() === '') return conversation;
  const unsure = await tx.events.unsureSend(conversation.id);
  if (unsure === null) return conversation;
  const draft = await tx.drafts.lock(unsure.draftId);
  const bubbles = draft?.finalBubbles ?? draft?.bubbles ?? [];
  return bubbles.some((bubble) => bubble.trim() === text.trim())
    ? settle(tx, conversation, unsure, true, meta)
    : conversation;
}
