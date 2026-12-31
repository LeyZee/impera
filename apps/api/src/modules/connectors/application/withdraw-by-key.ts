import type { Withdraw } from '../../conversations';
import type { AccountStore } from '../domain/ports';
import type { SalesFeedFailure } from '../domain/sales-feed';

import type { KeyReadStore } from './read-by-key';
import type { SendingKey } from './send-by-key';

/** Told of a message no longer there: taken back before, or known there under another number. */
const NOT_THERE: ReadonlySet<string> = new Set(['HTTP 404', 'HTTP 409', 'HTTP 410']);

/** Refused: the message is still there. Anything else, nobody knows. */
function outcomeOf(failure: SalesFeedFailure): 'refused' | 'unknown' {
  if (failure.kind === 'refused' || failure.kind === 'rate_limited') return 'refused';
  if (failure.kind === 'unreachable' || NOT_THERE.has(failure.detail)) return 'unknown';
  return /^HTTP 4\d\d$/u.test(failure.detail) ? 'refused' : 'unknown';
}

/**
 * A message of hers taken back from his conversation with the sending key (ADR 0213 § 25), the session dead or not:
 * only where Impera may write, on an account whose message numbers were proved the same both ways.
 */
export function createWithdrawByKey(deps: {
  readonly accounts: Pick<AccountStore, 'get'>;
  readonly store: Pick<KeyReadStore, 'linked'>;
  readonly keyOf: (account: {
    readonly platform: SendingAccount['platform'];
    readonly platformModelId: string;
  }) => Promise<SendingKey | null>;
}): Withdraw {
  return async (conversation, platformMessageId) => {
    const account = await deps.accounts.get(conversation.creatorId, conversation.platformAccountId);
    if (account?.config.writes !== true) return null;
    const linked = await deps.store.linked(account);
    if (linked?.keyReadProvedAt == null) return null;
    const key = await deps.keyOf(linked);
    if (key === null) return null;
    const answer = await key.sender.withdraw(conversation.platformConversationId, platformMessageId);
    return answer.ok ? 'withdrawn' : outcomeOf(answer.failure);
  };
}

type SendingAccount = NonNullable<Awaited<ReturnType<KeyReadStore['linked']>>>;
