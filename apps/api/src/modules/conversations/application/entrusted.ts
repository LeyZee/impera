import type { Conversation, Transaction } from '../domain/ports';

/**
 * How long after her last message a fan still answers in the same conversation: the agent's own reading of a sitting
 * (`turn-history.ts`). Past it, his message opens another one.
 */
const SAME_CONVERSATION_MS = 2 * 60 * 60_000;
/** Enough to find her last message under a burst of his. */
const LAST_WORDS = 50;

/** Whether the agency entrusts him to the agent (ADR 0209): asked before anything she writes of herself. */
export async function isEntrusted(tx: Transaction, conversation: Conversation): Promise<boolean> {
  return tx.audience === undefined || (await tx.audience.of(conversation.fanId)).entrusted;
}

/**
 * Whether she answers his message (ADR 0209): he is hers, or he left her lists in the middle of a conversation she
 * holds, which she finishes. Taken away by hand, she stops at once. His message otherwise stays `pending`: the
 * chatters read it in « À répondre ».
 */
export async function answersHim(tx: Transaction, conversation: Conversation): Promise<boolean> {
  if (tx.audience === undefined) return true;
  const { entrusted, excluded } = await tx.audience.of(conversation.fanId);
  if (entrusted) return true;
  if (excluded || conversation.lastInboundAt === null) return false;
  const history = await tx.messages.history(conversation.id, LAST_WORDS);
  const hers = history.findLast((message) => message.direction === 'outbound');
  return (
    hers?.author === 'ai' && conversation.lastInboundAt.getTime() - hers.at.getTime() < SAME_CONVERSATION_MS
  );
}
