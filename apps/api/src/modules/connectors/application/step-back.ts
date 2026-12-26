import type { ConversationId, CreatorId } from '@impera/contracts';

import type { KeyConversationReader, KeyLinkedAccount } from '../domain/key-reading';
import type { IngestMessage, JobLogger } from '../domain/ports';

import type { KeyReadStore } from './read-by-key';

/** `conversations.stepBack`, injected: the agent leaves the conversation to the person who wrote in it. */
export type StepBack = (input: {
  readonly creatorId: CreatorId;
  readonly conversationId: ConversationId;
  readonly correlationId: string;
}) => Promise<{ readonly changed: boolean }>;

/**
 * Ingestion, and one question more when someone may have written to a fan the agent answers alone (ADR 0213 § 17). The
 * session cannot tell a chatter's message from one sent to everyone; the export of the agency key can. Asked only then,
 * for that one message, and the agent steps back only on a clear yes: a message sent to every fan must never take them
 * all from her. A key that cannot say leaves things as they were, and it is logged.
 */
export function createIngestSteppingBack(deps: {
  readonly ingest: IngestMessage;
  readonly store: Pick<KeyReadStore, 'linked'>;
  readonly readerOf: (account: KeyLinkedAccount) => Promise<Pick<KeyConversationReader, 'isByHand'> | null>;
  readonly stepBack: StepBack;
  readonly logger: JobLogger;
}): IngestMessage {
  async function isByHand(input: Parameters<IngestMessage>[0]): Promise<boolean | null> {
    const account = await deps.store.linked({ id: input.platformAccountId, creatorId: input.creatorId });
    const reader = account === null ? null : await deps.readerOf(account);
    if (reader === null) return null;
    const read = await reader.isByHand(input.platformConversationId, {
      messageId: input.message.ref.id,
      sentAt: new Date(input.message.createdAt),
    });
    return read.ok ? read.value : null;
  }

  return async (input) => {
    const result = await deps.ingest(input);
    if (result.mayStepBack !== true || result.conversationId === undefined) return result;
    const { creatorId, correlationId } = input;
    const { conversationId } = result;
    try {
      const byHand = await isByHand(input);
      if (byHand === null) deps.logger.warn({ conversationId }, 'step back: nobody can tell who wrote');
      if (byHand === true) {
        const { changed } = await deps.stepBack({ creatorId, conversationId, correlationId });
        if (changed) deps.logger.info({ conversationId }, 'step back: a person wrote to him');
      }
    } catch (error) {
      // His message is stored: the reading goes on whatever this question met.
      deps.logger.warn(
        { conversationId, err: error instanceof Error ? error.name : 'unknown' },
        'step back: failed',
      );
    }
    return result;
  };
}
