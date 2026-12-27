import { describe, expect, it } from 'vitest';

import { compareCopies, proofOf, readFrom, type KeyMessage, type StoredConversation } from '../key-reading';

const AT = '2026-12-01T18:00:00.000Z';

const read = (id: string, text: string, over: Partial<KeyMessage> = {}): KeyMessage => ({
  ref: { platform: 'reveal', id },
  conversationRef: { platform: 'reveal', id: 'conv_1' },
  direction: 'inbound',
  author: 'fan',
  text,
  media: [],
  priceMinor: null,
  currency: null,
  isPaid: false,
  createdAt: AT,
  platformFanId: 'fan_1',
  ...over,
});

const stored = (...messages: readonly [string, string][]): StoredConversation => ({
  platformConversationId: 'conv_1',
  platformFanId: 'fan_1',
  messages: messages.map(([platformMessageId, text]) => ({
    platformMessageId,
    direction: 'inbound',
    text,
    createdAt: new Date(AT),
  })),
});

describe('the proof before the key writes anything', () => {
  it('counts the messages found again, whatever is new beside them', () => {
    const one = compareCopies(stored(['m1', 'a'], ['m2', 'b'], ['m3', 'c']), [
      read('m1', 'a'),
      read('m2', 'b'),
      read('m3', 'c'),
      read('m4', 'new'),
    ]);
    expect(one).toEqual({ matches: 3, contradiction: null });
    expect(proofOf([one])).toBe('proved');
  });

  it('is not given by too few of them, nor by an id whose words differ', () => {
    expect(proofOf([])).toBe('too_few');
    const one = compareCopies(stored(['m1', 'a'], ['m2', 'b'], ['m3', 'c']), [
      read('m1', 'a'),
      read('m2', 'b'),
      read('m3', 'other'),
    ]);
    expect(proofOf([one])).toBe('too_few');
  });

  it('is refused by one contradiction, however many messages match elsewhere', () => {
    const good = { matches: 30, contradiction: null };
    const twin = compareCopies(stored(['m1', 'a']), [read('x1', 'a')]);
    expect(proofOf([good, twin])).toBe('other_ids');
    const other = compareCopies(stored(['m1', 'a']), [read('m1', 'a', { platformFanId: 'fan_2' })]);
    expect(proofOf([good, other])).toBe('other_fan');
  });

  it('does not take the same words sent twice at once for another id', () => {
    const one = compareCopies(stored(['m1', 'a'], ['m2', 'a']), [
      read('m1', 'a'),
      read('m2', 'a'),
      read('m3', 'a'),
    ]);
    expect(one).toEqual({ matches: 2, contradiction: null });
  });
});

describe('readFrom', () => {
  const early = new Date('2026-12-01T00:00:00.000Z');
  const late = new Date('2026-12-02T00:00:00.000Z');
  it('starts from the latest of both ways', () => {
    expect(readFrom({ lastPollAt: early, keyReadAt: late })).toBe(late);
    expect(readFrom({ lastPollAt: late, keyReadAt: early })).toBe(late);
    expect(readFrom({ lastPollAt: early, keyReadAt: null })).toBe(early);
    expect(readFrom({ lastPollAt: null, keyReadAt: null })).toBeNull();
  });
});
