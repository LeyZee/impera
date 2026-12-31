import { ConnectorConfigSchema, CreatorIdSchema, PlatformAccountIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { KeyOffer, KeyReadAccount } from '../../domain/key-reading';
import { MemorySendJournal } from '../../infra/__tests__/memory-send-journal';
import { createKeyOffers } from '../key-offers';

const START = new Date('2026-12-26T18:00:00.000Z');
const account: KeyReadAccount = {
  id: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000aa'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000bb'),
  platform: 'reveal',
  sessionState: 'expired',
  lastPollAt: null,
  consecutiveErrors: 0,
  pausedUntil: null,
  config: ConnectorConfigSchema.parse({}),
  platformModelId: 'model_test_01',
  keyReadAt: START,
  keyReadProvedAt: START,
};
const day = (n: number) => new Date(START.getTime() - n * 24 * 3_600_000);
const offer = (messageId: string, daysAgo: number, of: Partial<KeyOffer> = {}): KeyOffer => ({
  messageId,
  stepRef: null,
  priceMinor: 1234,
  isPaid: false,
  mediaIds: ['media_1'],
  sentAt: day(daysAgo),
  ...of,
});

function world(
  offers: readonly KeyOffer[] | null,
  of: { conversation?: string | null; proved?: boolean } = {},
) {
  const journal = new MemorySendJournal();
  const read = createKeyOffers({
    store: {
      readable: () =>
        Promise.resolve({
          ...account,
          keyReadProvedAt: of.proved === false ? null : account.keyReadProvedAt,
        }),
      conversationOf: () => Promise.resolve(of.conversation === undefined ? 'conv_1' : of.conversation),
    },
    readerOf: () =>
      Promise.resolve({
        offers: () =>
          Promise.resolve(
            offers === null
              ? { ok: false as const, failure: { kind: 'unreachable' as const } }
              : { ok: true as const, value: offers },
          ),
      }),
    sends: () => journal,
  });
  return {
    journal,
    read: () => read({ creatorId: account.creatorId, platformAccountId: account.id }, 'fan_1'),
  };
}
const attempt = (idempotencyKey: string, scriptRef: string, via: 'session' | 'key') => ({
  idempotencyKey,
  platformConversationId: 'conv_1',
  fingerprint: 'f',
  scriptRef,
  via,
  startedAt: START,
});

describe('his offers read with the agency key', () => {
  it('knows the steps by the export and by our journal, and which he bought', async () => {
    const { journal, read } = world([
      offer('m_1', 9, { stepRef: 'by_session', isPaid: true }),
      offer('m_2', 3, { isPaid: true }),
      offer('m_3', 1),
      offer('m_4', 0, { priceMinor: 0 }),
    ]);
    await journal.begin(attempt('a', 'by_key', 'key'));
    await journal.settle('a', 'm_2', day(3));
    await journal.begin(attempt('b', 'nobody_knows', 'key'));
    // The session leaves its failed attempts behind: it never reached him, the export would name it.
    await journal.begin(attempt('c', 'failed', 'session'));
    const step = (id: string, purchased: boolean) => ({ stepRef: { platform: 'reveal', id }, purchased });
    expect(await read()).toEqual({
      history: [step('by_session', true), step('by_key', true), step('nobody_knows', false)],
      lastOfferAt: day(1),
      lastPurchaseAt: day(3),
    });
  });

  it('says nothing where the key was never proved, and fails when it cannot read', async () => {
    expect(await world([], { proved: false }).read()).toBeNull();
    expect(await world(null).read()).toBe('failed');
    expect(await world([], { conversation: null }).read()).toBe('failed');
  });
});
