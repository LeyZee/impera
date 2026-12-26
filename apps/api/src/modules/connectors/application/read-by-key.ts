import type { ConversationSnapshot, JobPayload, PlatformAccountId } from '@impera/contracts';

import {
  compareCopies,
  proofOf,
  readFrom,
  type KeyConversationReader,
  type KeyLinkedAccount,
  type KeyReadAccount,
  type StoredConversation,
} from '../domain/key-reading';
import type { Clock, FanNoteStore, IngestMessage, JobLogger, PlatformConversationKey } from '../domain/ports';
import { CATCH_UP_AFTER_HOURS, POLL_OVERLAP_SECONDS } from '../domain/rhythm';
import type { SalesFeedFailure } from '../domain/sales-feed';

import { keepFans } from './fan-notes';
import { ingestConversation } from './ingest-conversation';

/** Conversations opened in one run, a call each at least: the sales are read each minute with the same key. */
export const CONVERSATIONS_PER_KEY_READ = 30;
/** An access missing, a shape unknown or ids that are not the session's do not mend in a minute. */
const RETRY_AFTER_REFUSAL_MS = 3_600_000;
/** Neither way ever read the account: the last day, as a first poll does. */
const FIRST_READ_LOOKBACK_MS = 24 * 3_600_000;

export interface KeyReadStore {
  /** The account when its linked model is its session's own, whatever its session's state. */
  linked(account: Pick<KeyLinkedAccount, 'id' | 'creatorId'>): Promise<KeyLinkedAccount | null>;
  /** The account when the key may read it now, under her tenant. */
  readable(
    payload: Pick<JobPayload<'connector.read_by_key'>, 'creatorId' | 'platformAccountId'>,
  ): Promise<KeyReadAccount | null>;
  /** The platform's id of his conversation on this account; `null` when Impera never saw it. */
  conversationOf(account: KeyReadAccount, platformFanId: string): Promise<string | null>;
  /** Who he is on the platform, in a conversation of this account; `null` when Impera never saw it. */
  fanOf(
    conversation: PlatformConversationKey,
  ): Promise<{ readonly platformFanId: string; readonly displayName: string } | null>;
  /** The conversations the session read last, each with its latest messages. */
  storedConversations(account: KeyReadAccount): Promise<readonly StoredConversation[]>;
  recordProof(account: KeyReadAccount, at: Date): Promise<void>;
  /** Everything up to `at` is read. */
  recordRead(account: KeyReadAccount, at: Date): Promise<void>;
}

/** A failure of the key inside `ingestConversation`, whose reader throws. */
class KeyReadFailed extends Error {
  constructor(readonly failure: SalesFeedFailure) {
    super(`key read: ${failure.kind}`);
  }
}

/**
 * `connector.read_by_key` (ADR 0050, avenant du 24/12/2026 au soir), on the account's serial queue: her fans' messages
 * read with the agency key while the session is expired, and ingested like a poll's. The first run compares the key's
 * copies with the session's and stores nothing until they are the same messages. Nothing here touches the session's own
 * date: once it is back, its first poll reads again from where it stopped, and completes what the key does not say.
 */
export function createReadByKeyJob(deps: {
  readonly store: KeyReadStore;
  /** The reader of this account; `null` when no key is kept or the platform's key reads no conversation. */
  readonly readerOf: (account: KeyReadAccount) => Promise<KeyConversationReader | null>;
  readonly ingest: IngestMessage;
  /** The team's notes about her fans, kept as the list gives them. */
  readonly fanNotes?: FanNoteStore;
  readonly clock: Clock;
}) {
  // Kept in this process: a restart costs one call that is refused again, or conversations read once more.
  const quietUntil = new Map<PlatformAccountId, number>();
  const alreadyRead = new Map<PlatformAccountId, Map<string, string>>();

  /** Is it the same store of messages? Asked until it is, never again after. */
  async function prove(
    account: KeyReadAccount,
    reader: KeyConversationReader,
  ): Promise<ReturnType<typeof proofOf>> {
    const comparisons: ReturnType<typeof compareCopies>[] = [];
    for (const stored of await deps.store.storedConversations(account)) {
      const [oldest] = [...stored.messages].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      if (oldest === undefined) continue;
      const read = await reader.readMessages(
        { platform: account.platform, id: stored.platformConversationId },
        oldest.createdAt,
      );
      if (!read.ok) throw new KeyReadFailed(read.failure);
      comparisons.push(compareCopies(stored, read.value));
    }
    return proofOf(comparisons);
  }

  async function readAll(
    account: KeyReadAccount,
    reader: KeyConversationReader,
    now: Date,
    correlationId: string,
    logger: JobLogger,
  ): Promise<void> {
    const from = readFrom(account)?.getTime() ?? now.getTime() - FIRST_READ_LOOKBACK_MS;
    const since = new Date(from - POLL_OVERLAP_SECONDS * 1_000);
    const listed = await reader.listConversations(since);
    if (!listed.ok) throw new KeyReadFailed(listed.failure);
    const done = alreadyRead.get(account.id) ?? new Map<string, string>();
    for (const [id, at] of done) if (Date.parse(at) < since.getTime()) done.delete(id);
    alreadyRead.set(account.id, done);
    // The latest to move first: after a long stop, the fans who are there now do not wait behind the others.
    const moved = listed.value
      .filter((conversation) => done.get(conversation.ref.id) !== conversation.lastMessageAt)
      .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
    let created = 0;
    let otherFan = 0;
    const connectorOf = (fanId: string) => ({
      fetchMessages: async (conversation: ConversationSnapshot['ref']) => {
        const read = await reader.readMessages(conversation, since);
        if (!read.ok) throw new KeyReadFailed(read.failure);
        // Another fan's words are never stored under this one, whatever the export says (Sécurité, 24/12/2026).
        const his = read.value.filter((one) => one.platformFanId === null || one.platformFanId === fanId);
        otherFan += read.value.length - his.length;
        return his;
      },
    });
    for (const conversation of moved.slice(0, CONVERSATIONS_PER_KEY_READ)) {
      created += await ingestConversation(
        connectorOf(conversation.fanRef.id),
        deps.ingest,
        account,
        conversation,
        {
          since,
          correlationId,
          catchUp: new Date(now.getTime() - CATCH_UP_AFTER_HOURS * 3_600_000),
        },
      );
      if (conversation.lastMessageAt !== null) done.set(conversation.ref.id, conversation.lastMessageAt);
    }
    await keepFans(deps.fanNotes, account, listed.value);
    const left = Math.max(0, moved.length - CONVERSATIONS_PER_KEY_READ);
    // The date moves only once every conversation was read: one left behind would lose its older messages.
    if (left === 0) await deps.store.recordRead(account, now);
    if (otherFan > 0)
      logger.warn({ platformAccountId: account.id, otherFan }, 'key read: messages of another fan, left out');
    logger.info(
      { platformAccountId: account.id, conversations: moved.length - left, left, created },
      'key read: done',
    );
  }

  return async (payload: JobPayload<'connector.read_by_key'>, logger: JobLogger): Promise<void> => {
    const now = deps.clock.now();
    const where = { platformAccountId: payload.platformAccountId };
    if ((quietUntil.get(payload.platformAccountId) ?? 0) > now.getTime()) return;
    const account = await deps.store.readable(payload);
    // The session is back since this run was asked, or the model is no longer linked.
    if (account === null) return;
    const reader = await deps.readerOf(account);
    if (reader === null) return;
    try {
      if (account.keyReadProvedAt === null) {
        const verdict = await prove(account, reader);
        if (verdict !== 'proved') {
          quietUntil.set(account.id, now.getTime() + RETRY_AFTER_REFUSAL_MS);
          logger.warn({ ...where, verdict }, 'key read: not the session’s messages, nothing stored');
          return;
        }
        await deps.store.recordProof(account, now);
        logger.info(where, 'key read: the same messages as the session’s');
      }
      await readAll(account, reader, now, payload.correlationId, logger);
    } catch (error) {
      if (!(error instanceof KeyReadFailed)) throw error;
      const { failure } = error;
      const wait =
        failure.kind === 'rate_limited'
          ? failure.retryAfterMs
          : failure.kind === 'unreachable'
            ? 0
            : RETRY_AFTER_REFUSAL_MS;
      if (wait > 0) quietUntil.set(account.id, now.getTime() + wait);
      // The kind and the place, never a value of the answer.
      logger.warn({ ...where, ...failure }, 'key read: failed');
    }
  };
}
