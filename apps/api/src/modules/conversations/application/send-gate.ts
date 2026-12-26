import type { BlockedReason, Conversation, Draft, Transaction } from '../domain/ports';

/**
 * What keeps this draft from leaving now. A dead session keeps everything back, except words a person approved in
 * Copilote when the agency key both reads his messages and may write (ADR 0213 § 7). A step of her script waits for
 * the session, which alone sends one; so does Automatique, where nobody reads what leaves.
 */
export async function sendBlockedBy(
  tx: { readonly gate: Pick<Transaction['gate'], 'blockedReason' | 'canSendByKey'> },
  conversation: Parameters<Transaction['gate']['blockedReason']>[0] & Pick<Conversation, 'mode'>,
  draft: Pick<Draft, 'scriptStep'>,
  now: Date,
): Promise<BlockedReason | null> {
  const blocked = await tx.gate.blockedReason(conversation);
  if (blocked !== 'session_expired' || conversation.mode !== 'copilot' || draft.scriptStep !== null)
    return blocked;
  return (await tx.gate.canSendByKey(conversation, now)) ? null : blocked;
}
