import { createHash } from 'node:crypto';

import type { SendResult } from '@impera/contracts';

import type { KeyConversationReader, KeyReadAccount } from '../domain/key-reading';
import { REPLAY_WINDOW_MS, type KeyMessageSender } from '../domain/key-sending';
import {
  ConnectorError,
  KeySendsCeilingReached,
  MessageTextRefused,
  SendOutcomeUnknown,
} from '../domain/platform-connector';
import type { Clock, ConnectorAccount, SendJournal } from '../domain/ports';
import type { SalesFeedFailure } from '../domain/sales-feed';

import type { KeyReadStore } from './read-by-key';

/**
 * The session's own pace (reveal-connector-spec.md § 5): a runaway stops here before it reaches the fans. Kept in this
 * process, so each worker counts its own.
 */
const SENDS_PER_MINUTE = 20;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 3_600_000;
/** « Réessayez quelques secondes plus tard », and the time the platform takes to list what it took. */
const SETTLE_SECONDS = 5;

/** The key as it is kept, and since when: a message asked with another one is unknown to it. */
export interface SendingKey {
  readonly sender: KeyMessageSender;
  readonly since: Date;
}

/** Sends a text with the agency key; `null` when the key may not write for this account. */
export type SendByKey = (
  account: Pick<ConnectorAccount, 'id' | 'creatorId'>,
  platformConversationId: string,
  text: string,
  idempotencyKey: string,
) => Promise<SendResult | null>;

/** A UUID the platform accepts, the same for the same send of the same account. */
export function idempotencyUuid(accountId: string, key: string): string {
  const hex = createHash('sha256').update(`${accountId}:${key}`).digest('hex');
  const variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(18, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function errorOf(failure: SalesFeedFailure): ConnectorError {
  switch (failure.kind) {
    case 'rate_limited':
      return new ConnectorError('rate_limited', 'key send: rate limited', {
        retryAfterSeconds: Math.ceil(failure.retryAfterMs / 1_000),
      });
    case 'unreachable':
      return new ConnectorError('transient', 'key send: unreachable');
    case 'refused':
      return new ConnectorError('fatal', `key send: ${failure.errorKind}`);
    case 'unexpected_answer':
      return new ConnectorError('fatal', `key send: ${failure.detail}`);
  }
}

/**
 * Her words sent with the agency key while the session is dead (ADR 0213 § 7), under the send journal the session uses:
 * the attempt is recorded before the platform is called, its id once known. Only on an account whose messages were
 * proved the same both ways: a send recorded under another id would come back as a second message.
 *
 * An attempt left without an answer is looked for first. Not found, it is asked again only when the platform would
 * give back the message it already made: asked with this very key, and not too long ago. Otherwise nobody can tell
 * whether he has it, and nothing leaves.
 */
export function createSendByKey(deps: {
  readonly store: Pick<KeyReadStore, 'readable'>;
  readonly readerOf: (account: KeyReadAccount) => Promise<Pick<KeyConversationReader, 'findSend'> | null>;
  readonly keyOf: (account: KeyReadAccount) => Promise<SendingKey | null>;
  readonly sends: (account: KeyReadAccount) => SendJournal;
  readonly fingerprintOf: (text: string) => string;
  /**
   * The most an account sends this way in 24 hours, a setting: another attempt of the same message is not another. Read,
   * then written: two messages at the same instant may pass it by one, which a safety ceiling can bear.
   */
  readonly perDay: number;
  readonly clock: Clock;
}): SendByKey {
  let sentAt: number[] = [];

  function pace(): void {
    const now = deps.clock.now().getTime();
    sentAt = sentAt.filter((at) => at > now - MINUTE_MS);
    const [oldest] = sentAt;
    if (oldest !== undefined && sentAt.length >= SENDS_PER_MINUTE)
      throw new ConnectorError('rate_limited', 'key send: our own pace', {
        retryAfterSeconds: Math.max(1, Math.ceil((oldest + MINUTE_MS - now) / 1_000)),
      });
    sentAt.push(now);
  }

  return async ({ id, creatorId }, platformConversationId, text, idempotencyKey) => {
    const account = await deps.store.readable({ creatorId, platformAccountId: id });
    if (account?.keyReadProvedAt == null) return null;
    const [key, reader] = await Promise.all([deps.keyOf(account), deps.readerOf(account)]);
    if (key === null || reader === null) return null;
    const journal = deps.sends(account);
    const fingerprint = deps.fingerprintOf(text);
    const settled = async (messageId: string, at: Date): Promise<SendResult> => {
      await journal.settle(idempotencyKey, messageId, at);
      return { messageRef: { platform: account.platform, id: messageId }, sentAt: at.toISOString() };
    };

    const prior = await journal.find(idempotencyKey);
    if (prior !== null) {
      if (prior.platformConversationId !== platformConversationId || prior.fingerprint !== fingerprint)
        throw new ConnectorError('fatal', 'key send: idempotency key already used for another message');
      if (prior.platformMessageId !== null)
        return {
          messageRef: { platform: account.platform, id: prior.platformMessageId },
          sentAt: (prior.sentAt ?? prior.startedAt).toISOString(),
        };
      const found = await reader.findSend(prior);
      if (!found.ok) throw new SendOutcomeUnknown('key send: the first attempt cannot be looked for');
      if (found.value !== null) return settled(found.value.ref.id, found.value.sentAt);
      const age = deps.clock.now().getTime() - prior.startedAt.getTime();
      if (prior.via !== 'key' || prior.startedAt < key.since || age > REPLAY_WINDOW_MS)
        throw new SendOutcomeUnknown('key send: nobody can tell whether the first attempt left');
    }

    if (prior === null) {
      const today = await journal.countByKey(new Date(deps.clock.now().getTime() - DAY_MS));
      if (today >= deps.perDay) throw new KeySendsCeilingReached();
    }
    pace();
    const attempt = await journal.begin({
      idempotencyKey,
      platformConversationId,
      fingerprint,
      scriptRef: null,
      via: 'key',
      startedAt: deps.clock.now(),
    });
    const answer = await key.sender.sendText(
      platformConversationId,
      text,
      idempotencyUuid(account.id, idempotencyKey),
    );
    switch (answer.kind) {
      case 'in_progress':
        throw new SendOutcomeUnknown('key send: still in progress', { retryAfterSeconds: SETTLE_SECONDS });
      case 'text_refused':
        throw new MessageTextRefused();
      case 'failed':
        // A first attempt refused never left. Its answer lost, or an earlier attempt behind it, nobody knows.
        if (prior !== null || answer.failure.kind === 'unreachable')
          throw new SendOutcomeUnknown('key send: no answer to say whether it left');
        throw errorOf(answer.failure);
      case 'taken': {
        // It left. Its id as the conversation lists it, the one the reading will find; else the one the answer named.
        const listed = await reader.findSend(attempt);
        if (listed.ok && listed.value !== null) return settled(listed.value.ref.id, listed.value.sentAt);
        if (answer.messageId !== null) return settled(answer.messageId, deps.clock.now());
        throw new SendOutcomeUnknown('key send: taken, not listed yet', {
          retryAfterSeconds: SETTLE_SECONDS,
        });
      }
    }
  };
}
