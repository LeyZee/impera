import type { ConversationSnapshot, ExternalMedia, ExternalMessage } from '@impera/contracts';

import type { ConnectorAccount, ConnectorSend } from './ports';
import type { SalesFeedResult } from './sales-feed';

/**
 * Her conversations read with the agency key while the bot's session is expired (ADR 0050, avenant du 24/12/2026 au
 * soir). The session stays the first way: it says more (kinds of media, stories, who wrote). The key only keeps the
 * fans' words coming until the next « Sync »; it sends nothing.
 */

/** What the account knows that the export does not say. */
export interface KeyReadContext {
  /** The kind of each of her vault's media, by the platform's id; one it does not hold is not returned. */
  kindsOf(mediaIds: readonly string[]): Promise<ReadonlyMap<string, ExternalMedia['kind']>>;
  /** Which of these message ids are sends of ours, in this conversation. */
  ownIds(platformConversationId: string, messageIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** What her automations write, as last read by the session or told by the agency. */
  automations(): Promise<{ readonly openers: readonly string[]; readonly welcomes: readonly string[] }>;
}

/** A platform's conversations through the agency key, for one model. */
export interface KeyConversationReader {
  /** The conversations that moved since then, in no promised order. */
  listConversations(since: Date): Promise<SalesFeedResult<readonly ConversationSnapshot[]>>;
  /**
   * One page of what is kept of the fans (the team's note, where he stands), every conversation of the model whatever
   * its age; `next`: where the rest starts.
   */
  fansPage(after: string | null): Promise<
    SalesFeedResult<{
      readonly fans: readonly Pick<ConversationSnapshot, 'fanRef' | 'note' | 'fanPresence'>[];
      readonly next: string | null;
    }>
  >;
  /** Its messages since then, oldest first; what was deleted or signed by nobody known is left out. */
  readMessages(
    conversation: ConversationSnapshot['ref'],
    since: Date,
  ): Promise<SalesFeedResult<readonly KeyMessage[]>>;
  /** The message an attempt of ours became; `null` when the conversation holds none, deleted ones looked at too. */
  findSend(
    attempt: Pick<ConnectorSend, 'platformConversationId' | 'fingerprint' | 'scriptRef' | 'startedAt'>,
  ): Promise<SalesFeedResult<{ readonly ref: ExternalMessage['ref']; readonly sentAt: Date } | null>>;
  /**
   * Whether a person wrote this message of the creator's side to him alone; `false` when it went to everyone or is a
   * send of ours, `null` when the conversation does not list it (yet), or says nobody known wrote it.
   */
  isByHand(
    platformConversationId: string,
    message: { readonly messageId: string; readonly sentAt: Date },
  ): Promise<SalesFeedResult<boolean | null>>;
  /** Every script step and bundle he was sent since the conversation began, deleted ones too: he may have seen them. */
  offers(platformConversationId: string): Promise<SalesFeedResult<readonly KeyOffer[]>>;
}

/** What was put before him in his conversation from her side: a step of a script, a media sold. */
export interface KeyOffer {
  readonly messageId: string;
  /** The step it was sent from; `null` when the platform names none, as for every message sent with the key. */
  readonly stepRef: string | null;
  /** 0 when nothing was sold. */
  readonly priceMinor: number;
  readonly isPaid: boolean;
  /** The media of its bundle. */
  readonly mediaIds: readonly string[];
  readonly sentAt: Date;
}

export interface KeyMessage extends ExternalMessage {
  /** The fan who wrote it, `null` on the creator's side. */
  readonly platformFanId: string | null;
}

/** An account whose linked model is the very one of its session. */
export interface KeyLinkedAccount extends ConnectorAccount {
  readonly platformModelId: string;
}

/** An account the key may read: its session expired, its model linked in Réglages and the very one of its session. */
export interface KeyReadAccount extends KeyLinkedAccount {
  readonly keyReadAt: Date | null;
  readonly keyReadProvedAt: Date | null;
}

/** A message the session stored, to compare with the key's copy of it. */
interface StoredMessage {
  readonly platformMessageId: string;
  readonly direction: 'inbound' | 'outbound';
  readonly text: string;
  readonly createdAt: Date;
}

/** A conversation the session read, with its latest messages. */
export interface StoredConversation {
  readonly platformConversationId: string;
  readonly platformFanId: string;
  readonly messages: readonly StoredMessage[];
}

/** So many of the session's messages found again before the key may write anything. */
const PROOF_MATCHES_MIN = 3;

export type ProofVerdict = 'proved' | 'too_few' | 'other_ids' | 'other_fan';

/** One conversation compared: how many messages are the same under the same id, or what contradicts it. */
export function compareCopies(
  stored: StoredConversation,
  read: readonly KeyMessage[],
): { readonly matches: number; readonly contradiction: 'other_ids' | 'other_fan' | null } {
  const byId = new Map(stored.messages.map((message) => [message.platformMessageId, message]));
  const readIds = new Set(read.map((message) => message.ref.id));
  let matches = 0;
  for (const message of read) {
    if (message.platformFanId !== null && message.platformFanId !== stored.platformFanId)
      return { matches, contradiction: 'other_fan' };
    const known = byId.get(message.ref.id);
    if (known !== undefined) {
      if (known.direction === message.direction && known.text === message.text) matches += 1;
      continue;
    }
    // The same words at the same instant under another id: the ids are not the session's, each message would come twice.
    const twin = stored.messages.some(
      (other) =>
        !readIds.has(other.platformMessageId) &&
        other.text === message.text &&
        other.direction === message.direction &&
        other.createdAt.getTime() === Date.parse(message.createdAt),
    );
    if (twin) return { matches, contradiction: 'other_ids' };
  }
  return { matches, contradiction: null };
}

/**
 * May what the key reads be stored beside what the session stored? Ingestion knows a message by the platform's id: were
 * the export's ids others, every message would be written twice. Asked once per account, before the first word stored.
 */
export function proofOf(comparisons: readonly ReturnType<typeof compareCopies>[]): ProofVerdict {
  const contradiction = comparisons.find((one) => one.contradiction !== null)?.contradiction;
  if (contradiction != null) return contradiction;
  const matches = comparisons.reduce((sum, one) => sum + one.matches, 0);
  return matches >= PROOF_MATCHES_MIN ? 'proved' : 'too_few';
}

/** Where the reading starts again: the last instant either way had read everything up to. */
export function readFrom(account: Pick<KeyReadAccount, 'lastPollAt' | 'keyReadAt'>): Date | null {
  const { lastPollAt, keyReadAt } = account;
  if (lastPollAt === null || keyReadAt === null) return lastPollAt ?? keyReadAt;
  return lastPollAt > keyReadAt ? lastPollAt : keyReadAt;
}
