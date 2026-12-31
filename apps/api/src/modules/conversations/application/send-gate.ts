import type { BlockedReason, Conversation, Transaction } from '../domain/ports';

/**
 * What keeps this draft from leaving now. A dead session keeps everything back, except what a person approved in
 * Copilote, a step of her script included, when the agency key both reads his messages and may write (ADR 0213 §§ 7
 * and 15). Automatique waits for the session: there, nobody reads what leaves.
 */
export async function sendBlockedBy(
  tx: { readonly gate: Pick<Transaction['gate'], 'blockedReason' | 'canSendByKey'> },
  conversation: Parameters<Transaction['gate']['blockedReason']>[0] & Pick<Conversation, 'mode'>,
  now: Date,
): Promise<BlockedReason | null> {
  const blocked = await tx.gate.blockedReason(conversation);
  if (blocked !== 'session_expired' || conversation.mode !== 'copilot') return blocked;
  return (await tx.gate.canSendByKey(conversation, now)) ? null : blocked;
}
