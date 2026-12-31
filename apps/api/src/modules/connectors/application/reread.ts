import type { KeyConversationReader, KeyMessage, KeyReadAccount } from '../domain/key-reading';
import type { AccountStore, IngestMessage, PlatformConversationKey } from '../domain/ports';
import { POLL_OVERLAP_SECONDS } from '../domain/rhythm';

import { ingestConversation } from './ingest-conversation';
import type { KeyReadStore } from './read-by-key';
import type { ConnectorResolver } from './resolver';

/** The newest messages looked at just before a send: what came since the draft was written, never his history. */
const REREAD_MESSAGES = 20;

/**
 * His conversation read again just before something leaves (ADR 0213 § 17), and ingested like a poll's: a word of his,
 * or a chatter's, written since the draft then stops it. By the session while it lives, else by the agency key once
 * its messages were proved the same. `false` when neither way can read it: what is stored decides, as before.
 */
export function createReread(deps: {
  readonly accounts: Pick<AccountStore, 'get'>;
  readonly resolver: Pick<ConnectorResolver, 'forAccount'>;
  readonly store: Pick<KeyReadStore, 'readable' | 'fanOf'>;
  readonly readerOf: (account: KeyReadAccount) => Promise<Pick<KeyConversationReader, 'readMessages'> | null>;
  readonly ingest: IngestMessage;
}) {
  return async (
    conversation: PlatformConversationKey,
    since: Date,
    correlationId: string,
  ): Promise<boolean> => {
    const { creatorId, platformAccountId, platformConversationId } = conversation;
    const account = await deps.accounts.get(creatorId, platformAccountId);
    if (account === null) return false;
    const fan = await deps.store.fanOf(conversation);
    if (fan === null) return false;
    const from = new Date(since.getTime() - POLL_OVERLAP_SECONDS * 1_000);
    const snapshot = {
      ref: { platform: account.platform, id: platformConversationId },
      fanRef: { platform: account.platform, id: fan.platformFanId },
      fanDisplayName: fan.displayName,
    };
    const reading = { since: from, limit: REREAD_MESSAGES, correlationId, catchUp: false };
    if (account.sessionState !== 'expired') {
      const connector = await deps.resolver.forAccount(account);
      if (connector === null) return false;
      await ingestConversation(connector, deps.ingest, account, snapshot, reading);
      return true;
    }
    const readable = await deps.store.readable({ creatorId, platformAccountId });
    if (readable?.keyReadProvedAt == null) return false;
    const reader = await deps.readerOf(readable);
    const read = await reader?.readMessages(snapshot.ref, from);
    if (read?.ok !== true) return false;
    // Another fan's words are never stored under this one (Sécurité, 24/12/2026).
    const his = (message: KeyMessage) =>
      message.platformFanId === null || message.platformFanId === fan.platformFanId;
    await ingestConversation(
      { fetchMessages: () => Promise.resolve(read.value.filter(his)) },
      deps.ingest,
      account,
      snapshot,
      reading,
    );
    return true;
  };
}
