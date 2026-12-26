import type { VerifyResult } from '@impera/contracts';

import type { KeyConversationReader, KeyReadAccount } from '../domain/key-reading';
import type { ConnectorAccount, SendJournal } from '../domain/ports';

import type { KeyReadStore } from './read-by-key';

/** The message this attempt became; `null` when the key cannot say: nothing is concluded from its silence. */
export type KeySendCheck = (
  account: Pick<ConnectorAccount, 'id' | 'creatorId'>,
  platformConversationId: string,
  idempotencyKey: string,
) => Promise<VerifyResult | null>;

/**
 * A send whose answer was lost, looked for with the agency key once the session is dead too (ADR 0215 § 2): the
 * session can no longer say whether the fan has it, and a message taken for unsent is written to him twice. Only on
 * an account whose ids were proved the same both ways: an id of another kind, recorded, would double the message.
 */
export function createKeySendCheck(deps: {
  readonly store: Pick<KeyReadStore, 'readable'>;
  readonly readerOf: (account: KeyReadAccount) => Promise<KeyConversationReader | null>;
  readonly sends: (account: KeyReadAccount) => Pick<SendJournal, 'find' | 'settle'>;
}): KeySendCheck {
  return async ({ id, creatorId }, platformConversationId, idempotencyKey) => {
    const account = await deps.store.readable({ creatorId, platformAccountId: id });
    if (account?.keyReadProvedAt == null) return null;
    const journal = deps.sends(account);
    const send = await journal.find(idempotencyKey);
    if (send?.platformConversationId !== platformConversationId) return null;
    const reader = await deps.readerOf(account);
    if (reader === null) return null;
    const found = await reader.findSend(send);
    // Not listed is not unsent: the export may be late, so only a message found is an answer.
    if (!found.ok || found.value === null) return null;
    await journal.settle(idempotencyKey, found.value.ref.id, found.value.sentAt);
    return { status: 'sent', messageRef: found.value.ref };
  };
}
