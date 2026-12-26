import type { CreatorId, PlatformAccountId, SentScriptStep } from '@impera/contracts';

import type { KeyConversationReader, KeyOffer, KeyReadAccount } from '../domain/key-reading';
import type { SendJournal } from '../domain/ports';

import type { KeyReadStore } from './read-by-key';

/** What the agent asks before it sells, read with the agency key while the session is dead. */
export interface KeyOffers {
  readonly history: readonly SentScriptStep[];
  readonly lastOfferAt: Date | null;
  readonly lastPurchaseAt: Date | null;
}

/** `null` when the key may not write for this account; `'failed'` when it could not read: nothing is sold then. */
export type ReadKeyOffers = (
  account: { readonly creatorId: CreatorId; readonly platformAccountId: PlatformAccountId },
  platformFanId: string,
) => Promise<KeyOffers | 'failed' | null>;

const latest = (offers: readonly KeyOffer[]): Date | null =>
  offers.reduce<Date | null>((last, { sentAt }) => (last === null || sentAt > last ? sentAt : last), null);

/**
 * His offers, from the export of his conversation and our send journal: the export names the step of what the session
 * sent, the journal the step of what the key sent (ADR 0213 § 15). A purchase is dated by its send, as with the session.
 */
export function createKeyOffers(deps: {
  readonly store: Pick<KeyReadStore, 'readable' | 'conversationOf'>;
  readonly readerOf: (account: KeyReadAccount) => Promise<Pick<KeyConversationReader, 'offers'> | null>;
  readonly sends: (account: KeyReadAccount) => Pick<SendJournal, 'stepsIn'>;
}): ReadKeyOffers {
  return async (asked, platformFanId) => {
    const account = await deps.store.readable(asked);
    if (account?.keyReadProvedAt == null) return null;
    const [reader, conversation] = await Promise.all([
      deps.readerOf(account),
      deps.store.conversationOf(account, platformFanId),
    ]);
    if (reader === null) return null;
    if (conversation === null) return 'failed';
    const [read, ours] = await Promise.all([
      reader.offers(conversation),
      deps.sends(account).stepsIn(conversation),
    ]);
    if (!read.ok) return 'failed';

    const bought = new Set(read.value.filter((offer) => offer.isPaid).map((offer) => offer.messageId));
    const steps = new Map<string, boolean>();
    const add = (stepRef: string, purchased: boolean): void => {
      steps.set(stepRef, purchased || steps.get(stepRef) === true);
    };
    for (const offer of read.value) if (offer.stepRef !== null) add(offer.stepRef, offer.isPaid);
    for (const sent of ours)
      if (sent.via === 'key' || sent.platformMessageId !== null)
        add(
          sent.stepRef,
          sent.isPaid || (sent.platformMessageId !== null && bought.has(sent.platformMessageId)),
        );

    const priced = read.value.filter((offer) => offer.priceMinor > 0);
    return {
      history: [...steps].map(([id, purchased]) => ({
        stepRef: { platform: account.platform, id },
        purchased,
      })),
      lastOfferAt: latest(priced),
      lastPurchaseAt: latest(priced.filter((offer) => offer.isPaid)),
    };
  };
}
