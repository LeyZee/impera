import { createHash } from 'node:crypto';

import type { Money, SendResult } from '@impera/contracts';

import type { KeyConversationReader, KeyReadAccount } from '../domain/key-reading';
import { REPLAY_WINDOW_MS, type KeyMessageSender, type KeyOutgoing } from '../domain/key-sending';
import {
  ConnectorError,
  KeySendsCeilingReached,
  MessageTextRefused,
  RequestRefused,
  ScriptStepAlreadySent,
  ScriptStepByHand,
  ScriptStepDiscounted,
  ScriptStepMediaMissing,
  ScriptStepPriceChanged,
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

type SentAccount = Pick<ConnectorAccount, 'id' | 'creatorId'>;

/** Each `null` when the key may not write for this account. */
export interface SendByKey {
  text(
    account: SentAccount,
    platformConversationId: string,
    text: string,
    idempotencyKey: string,
  ): Promise<SendResult | null>;
  /** One step of her script, at the price the person approved and no other. */
  step(
    account: SentAccount,
    platformConversationId: string,
    stepRef: string,
    expectedPrice: Money,
    idempotencyKey: string,
  ): Promise<SendResult | null>;
  /** « En train d'écrire »; `false` when the key could not say it. Never an error: nothing depends on it. */
  typing(account: SentAccount, platformConversationId: string): Promise<boolean>;
}

/** What leaves: the step it comes from, and the message once it may leave, asked just before it does. */
interface Content {
  /** The words' own fingerprint; a step's needs its media, so it is known once read. */
  readonly fingerprint: string | null;
  readonly stepRef: string | null;
  readonly ready: () => Promise<{ readonly message: KeyOutgoing; readonly fingerprint: string }>;
}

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
      return /^HTTP 4\d\d$/u.test(failure.detail)
        ? new RequestRefused(`key send: ${failure.detail}`)
        : new ConnectorError('fatal', `key send: ${failure.detail}`);
  }
}

/** The price the key sells in: Reveal's cents of euro. */
const KEY_CURRENCY = 'EUR';

/**
 * Her messages sent with the agency key while the session is dead (ADR 0213 § 7), under the send journal the session
 * uses: the attempt is recorded before the platform is called, its id once known. Only on an account whose messages
 * were proved the same both ways: a send recorded under another id would come back as a second message.
 *
 * An attempt left without an answer is looked for first. Not found, it is asked again only when the platform would
 * give back the message it already made: asked with this very key, and not too long ago. Otherwise nobody can tell
 * whether he has it, and nothing leaves.
 */
export function createSendByKey(deps: {
  readonly store: Pick<KeyReadStore, 'readable'>;
  readonly readerOf: (
    account: KeyReadAccount,
  ) => Promise<Pick<KeyConversationReader, 'findSend' | 'offers'> | null>;
  readonly keyOf: (account: KeyReadAccount) => Promise<SendingKey | null>;
  readonly sends: (account: KeyReadAccount) => SendJournal;
  readonly fingerprintOf: (content: {
    readonly text: string;
    readonly scriptRef: string | null;
    readonly mediaIds: readonly string[];
    readonly attributed?: boolean;
  }) => string;
  readonly attributeScripts?: boolean;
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

  async function open({ id, creatorId }: SentAccount) {
    const account = await deps.store.readable({ creatorId, platformAccountId: id });
    if (account?.keyReadProvedAt == null || account.creatorId !== creatorId || account.id !== id) return null;
    const [key, reader] = await Promise.all([deps.keyOf(account), deps.readerOf(account)]);
    return key === null || reader === null ? null : { account, key, reader, journal: deps.sends(account) };
  }
  type Opened = NonNullable<Awaited<ReturnType<typeof open>>>;

  async function send(
    { account, key, reader, journal }: Opened,
    platformConversationId: string,
    content: Content,
    idempotencyKey: string,
  ): Promise<SendResult> {
    const settled = async (messageId: string, at: Date): Promise<SendResult> => {
      await journal.settle(idempotencyKey, messageId, at);
      return { messageRef: { platform: account.platform, id: messageId }, sentAt: at.toISOString() };
    };

    const prior = await journal.find(idempotencyKey);
    if (prior !== null) {
      if (
        prior.platformConversationId !== platformConversationId ||
        prior.scriptRef !== content.stepRef ||
        (content.fingerprint !== null && prior.fingerprint !== content.fingerprint)
      )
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

    const ready = await content.ready().catch((error: unknown) => {
      // Refused now, but the first attempt may have left before it was.
      if (prior !== null)
        throw new SendOutcomeUnknown('key send: no longer to send, a first attempt behind it');
      throw error;
    });
    if (prior !== null && prior.fingerprint !== ready.fingerprint)
      throw new SendOutcomeUnknown('key send: the step changed since the first attempt');
    if (prior === null) {
      const today = await journal.countByKey(new Date(deps.clock.now().getTime() - DAY_MS));
      if (today >= deps.perDay) throw new KeySendsCeilingReached();
    }
    pace();
    const attempt = await journal.begin({
      idempotencyKey,
      platformConversationId,
      fingerprint: ready.fingerprint,
      scriptRef: content.stepRef,
      via: 'key',
      startedAt: deps.clock.now(),
    });
    const answer = await key.sender.send(
      platformConversationId,
      ready.message,
      idempotencyUuid(account.id, idempotencyKey),
    );
    switch (answer.kind) {
      case 'in_progress':
        throw new SendOutcomeUnknown('key send: still in progress', { retryAfterSeconds: SETTLE_SECONDS });
      case 'text_refused':
        await journal.refuse(idempotencyKey);
        throw new MessageTextRefused();
      case 'failed':
        // A first attempt refused never left. Its answer lost, or an earlier attempt behind it, nobody knows.
        if (prior !== null || answer.failure.kind === 'unreachable')
          throw new SendOutcomeUnknown('key send: no answer to say whether it left');
        await journal.refuse(idempotencyKey);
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
  }

  /**
   * The step as the platform holds it now, under the refusals the session makes (ADR 0018 § 5, ADR 0098): never one he
   * already had, by whichever way it was sent, never at another price nor at a discount.
   */
  async function readyStep(
    { account, key, reader, journal }: Opened,
    platformConversationId: string,
    stepRef: string,
    expectedPrice: Money,
    idempotencyKey: string,
  ): Promise<{ readonly message: KeyOutgoing; readonly fingerprint: string }> {
    const read = await key.sender.readStep(account.platformModelId, stepRef);
    if (!read.ok) throw errorOf(read.failure);
    const step = read.value;
    if (step === null) throw new ConnectorError('not_found', 'key send: no such script step');
    const ours = await journal.stepsIn(platformConversationId);
    // The session leaves its failed attempts behind: those which did leave are listed below under their step.
    const had = ours.filter((sent) => sent.via === 'key' || sent.platformMessageId !== null);
    if (had.some((sent) => sent.stepRef === stepRef && sent.idempotencyKey !== idempotencyKey))
      throw new ScriptStepAlreadySent();
    const offers = await reader.offers(platformConversationId);
    if (!offers.ok) throw errorOf(offers.failure);
    const media = [...step.mediaIds].sort().join(',');
    if (
      offers.value.some(
        (offer) =>
          offer.stepRef === stepRef ||
          // Sold by hand from the vault, or by a step the platform does not name: the same media all the same.
          (offer.stepRef === null && media !== '' && [...offer.mediaIds].sort().join(',') === media),
      )
    )
      throw new ScriptStepAlreadySent();
    if (step.priceMinor !== expectedPrice.amountMinor || expectedPrice.currency !== KEY_CURRENCY)
      throw new ScriptStepPriceChanged();
    if (step.isDiscounted) throw new ScriptStepDiscounted();
    if (step.priceMinor > 0 && step.mediaIds.length === 0) throw new ScriptStepMediaMissing();
    if (step.hasGif) throw new ScriptStepByHand();
    const { text, priceMinor, mediaIds, teasingMediaIds } = step;
    return {
      message: {
        text,
        ...(deps.attributeScripts === true && { scriptRef: stepRef }),
        bundle: mediaIds.length === 0 ? null : { priceMinor, mediaIds, teasingMediaIds },
      },
      fingerprint: deps.fingerprintOf({
        text,
        scriptRef: stepRef,
        mediaIds,
        attributed: deps.attributeScripts === true,
      }),
    };
  }

  return {
    async text(account, platformConversationId, text, idempotencyKey) {
      const opened = await open(account);
      if (opened === null) return null;
      const fingerprint = deps.fingerprintOf({ text, scriptRef: null, mediaIds: [] });
      const ready = { message: { text, bundle: null }, fingerprint };
      return send(
        opened,
        platformConversationId,
        { fingerprint, stepRef: null, ready: () => Promise.resolve(ready) },
        idempotencyKey,
      );
    },
    async step(account, platformConversationId, stepRef, expectedPrice, idempotencyKey) {
      const opened = await open(account);
      if (opened === null) return null;
      return send(
        opened,
        platformConversationId,
        {
          fingerprint: null,
          stepRef,
          ready: () => readyStep(opened, platformConversationId, stepRef, expectedPrice, idempotencyKey),
        },
        idempotencyKey,
      );
    },
    async typing(account, platformConversationId) {
      const opened = await open(account);
      return opened !== null && (await opened.key.sender.showTyping(platformConversationId)).ok;
    },
  };
}
