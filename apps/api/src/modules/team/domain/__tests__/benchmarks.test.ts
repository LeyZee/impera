import type { BenchmarkSettings } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  type BenchmarkConversation,
  type BenchmarkFacts,
  type BenchmarkMessage,
  type BenchmarkSale,
  chatterBenchmarks,
  median,
  newBuyers,
  replyDelays,
  revenueConcentration,
  solicitedShare,
  syncCoverage,
  unansweredEnds,
  unsentPromises,
} from '../benchmarks';

// Invented settings and data: none of the agency's thresholds, no real fan.
const settings: BenchmarkSettings = {
  bandStarts: { night: 1, morning: 7, afternoon: 13, evening: 19 },
  engagedMinFanMessages: 2,
  topPayers: 2,
  coverageMinPercent: 70,
};
const zone = 'UTC';
const at = (iso: string) => new Date(`2026-11-20T${iso}:00Z`);

function msg(
  time: string,
  author: BenchmarkMessage['author'],
  extra: Partial<Omit<BenchmarkMessage, 'at' | 'author'>> = {},
): BenchmarkMessage {
  return { at: at(time), author, onWatch: author === 'fan', offer: false, ...extra };
}
const convo = (...messages: BenchmarkMessage[]): BenchmarkConversation => ({ messages });
const sale = (fanKey: string, netMinor: number, firstPurchase = false): BenchmarkSale => ({
  fanKey,
  netMinor,
  currency: 'EUR',
  firstPurchase,
});

describe('the engaged fans he solicited (ADR 0170 § 41)', () => {
  it('counts a fan as engaged from the set number of messages on his watch', () => {
    const engagedAndOffered = convo(
      msg('10:00', 'fan'),
      msg('10:05', 'fan'),
      msg('10:06', 'chatter', { offer: true }),
    );
    const engagedNoOffer = convo(msg('11:00', 'fan'), msg('11:01', 'fan'), msg('11:02', 'chatter'));
    const tooQuiet = convo(msg('12:00', 'fan'), msg('12:01', 'chatter', { offer: true }));
    const offWatch = convo(msg('12:00', 'fan', { onWatch: false }), msg('12:01', 'fan', { onWatch: false }));
    expect(solicitedShare([engagedAndOffered, engagedNoOffer, tooQuiet, offWatch], 2)).toEqual({
      count: 1,
      total: 2,
      percent: 50,
    });
  });

  it('does not credit him with an offer the agent or a mass message made', () => {
    const byOthers = convo(
      msg('10:00', 'fan'),
      msg('10:01', 'fan'),
      msg('10:02', 'other', { offer: true }),
      msg('10:03', 'mass', { offer: true }),
    );
    expect(solicitedShare([byOthers], 2)).toEqual({ count: 0, total: 1, percent: 0 });
  });
});

describe('his median reply delay by time band', () => {
  it('measures from the first fan message left waiting to his answer, in the band of the fan message', () => {
    const morning = convo(msg('08:00', 'fan'), msg('08:02', 'fan'), msg('08:10', 'chatter'));
    const morning2 = convo(msg('09:00', 'fan'), msg('09:04', 'chatter'));
    const evening = convo(msg('20:00', 'fan'), msg('20:30', 'chatter'));
    const delays = replyDelays([morning, morning2, evening], settings.bandStarts, zone);
    expect(delays).toEqual([
      { band: 'night', replies: 0, medianSeconds: null },
      { band: 'morning', replies: 2, medianSeconds: 420 },
      { band: 'afternoon', replies: 0, medianSeconds: null },
      { band: 'evening', replies: 1, medianSeconds: 1800 },
    ]);
  });

  it('ignores a wait someone else answered and one the platform or a mass message only touched', () => {
    const answeredByOther = convo(msg('08:00', 'fan'), msg('08:01', 'other'), msg('08:30', 'chatter'));
    const platformOnly = convo(
      msg('14:00', 'fan'),
      msg('14:01', 'platform'),
      msg('14:02', 'mass'),
      msg('14:20', 'chatter'),
    );
    const delays = replyDelays([answeredByOther, platformOnly], settings.bandStarts, zone);
    expect(delays.find((d) => d.band === 'morning')).toEqual({
      band: 'morning',
      replies: 0,
      medianSeconds: null,
    });
    expect(delays.find((d) => d.band === 'afternoon')).toEqual({
      band: 'afternoon',
      replies: 1,
      medianSeconds: 1200,
    });
  });

  it('reads the hour in the creator’s time zone', () => {
    // 05:30 UTC is 06:30 in Paris in November: still the night band of these invented settings.
    const early = convo(msg('05:30', 'fan'), msg('05:40', 'chatter'));
    const paris = replyDelays([early], settings.bandStarts, 'Europe/Paris');
    expect(paris.find((d) => d.band === 'night')?.replies).toBe(1);
  });
});

describe('his conversations that end on a fan left unanswered', () => {
  it('counts only his conversations, and not a mass or platform message as an answer', () => {
    const answered = convo(msg('10:00', 'fan'), msg('10:05', 'chatter'));
    const leftAfterMass = convo(msg('10:00', 'fan'), msg('10:05', 'mass'));
    const answeredByOther = convo(msg('10:00', 'fan'), msg('10:05', 'other'));
    const notHis = convo(msg('10:00', 'fan', { onWatch: false }));
    expect(unansweredEnds([answered, leftAfterMass, answeredByOther, notHis])).toEqual({
      count: 1,
      total: 3,
      percent: 33,
    });
  });
});

describe('the share of his revenue his biggest payers make', () => {
  it('adds the set number of biggest payers over all his sales', () => {
    const sales = [sale('a', 3000), sale('a', 1000), sale('b', 2000), sale('c', 1000), sale('d', 1000)];
    expect(revenueConcentration(sales, 2, 'EUR')).toEqual({
      currency: 'EUR',
      totalMinor: 8000,
      topMinor: 6000,
      payers: 4,
      percent: 75,
    });
  });

  it('says nothing over mixed currencies, and an empty period has no share', () => {
    expect(
      revenueConcentration([sale('a', 100), { ...sale('b', 100), currency: 'USD' }], 2, 'EUR'),
    ).toBeNull();
    expect(revenueConcentration([], 2, 'EUR')?.percent).toBeNull();
  });
});

describe('new buyers and announced contents', () => {
  it('counts each first-time buyer once', () => {
    expect(
      newBuyers([sale('a', 100, true), sale('a', 200, true), sale('b', 100), sale('c', 100, true)]),
    ).toBe(2);
  });

  it('counts the contents never sent', () => {
    expect(unsentPromises([{ sent: true }, { sent: false }, { sent: false }, { sent: true }])).toEqual({
      count: 2,
      total: 4,
      percent: 50,
    });
  });
});

describe('the sync coverage (§ 44)', () => {
  it('takes the lower of the two shares and marks the period partial under the setting', () => {
    const full = { conversationsKnown: 9, conversationsExpected: 10, salesKnown: 4, salesExpected: 4 };
    expect(syncCoverage(full, 70)).toMatchObject({ percent: 90, partial: false });
    const holes = { conversationsKnown: 9, conversationsExpected: 10, salesKnown: 2, salesExpected: 4 };
    expect(syncCoverage(holes, 70)).toMatchObject({ percent: 50, partial: true });
  });

  it('is not partial on an empty period and caps a known count above the expected one', () => {
    expect(
      syncCoverage({ conversationsKnown: 0, conversationsExpected: 0, salesKnown: 0, salesExpected: 0 }, 70),
    ).toMatchObject({
      percent: null,
      partial: false,
    });
    expect(
      syncCoverage({ conversationsKnown: 12, conversationsExpected: 10, salesKnown: 0, salesExpected: 0 }, 70)
        .percent,
    ).toBe(100);
  });
});

describe('the benchmarks of a period', () => {
  const conversations = [
    convo(msg('10:00', 'fan'), msg('10:01', 'fan'), msg('10:05', 'chatter', { offer: true })),
  ];
  const facts: BenchmarkFacts = {
    conversations,
    sales: [sale('a', 500, true)],
    promises: [{ sent: false }],
    coverage: { conversationsKnown: 1, conversationsExpected: 1, salesKnown: 1, salesExpected: 1 },
  };

  it('computes every figure on a covered period', () => {
    const result = chatterBenchmarks(facts, settings, zone, 'EUR');
    expect(result.coverage.partial).toBe(false);
    expect(result.solicited?.percent).toBe(100);
    expect(result.delays?.find((d) => d.band === 'morning')?.medianSeconds).toBe(300);
    expect(result.unansweredEnds?.count).toBe(0);
    expect(result.concentration?.percent).toBe(100);
    expect(result.newBuyers).toBe(1);
    expect(result.unsentPromises?.count).toBe(1);
  });

  it('leaves the delays and the omissions out of a partial period, never a good-looking zero', () => {
    const partial = chatterBenchmarks(
      { ...facts, coverage: { ...facts.coverage, conversationsExpected: 4 } },
      settings,
      zone,
      'EUR',
    );
    expect(partial.coverage.partial).toBe(true);
    expect(partial.solicited).toBeNull();
    expect(partial.delays).toBeNull();
    expect(partial.unansweredEnds).toBeNull();
    expect(partial.unsentPromises).toBeNull();
    expect(partial.concentration?.percent).toBe(100);
    expect(partial.newBuyers).toBe(1);
  });

  it('says nothing of announced contents until their register exists', () => {
    expect(chatterBenchmarks({ ...facts, promises: null }, settings, zone, 'EUR').unsentPromises).toBeNull();
  });
});

describe('the median', () => {
  it('takes the middle value, or the mean of the two middle ones rounded down', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2);
  });
});
