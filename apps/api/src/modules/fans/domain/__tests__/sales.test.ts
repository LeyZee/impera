import { describe, expect, it } from 'vitest';

import { dayPartOf, fanSalesOf, isHabit, type Offer, type Purchase } from '../sales';

const day = (n: number): Date => new Date(Date.UTC(2026, 10, n, 22));
const purchase = (n: number, amountMinor: number, patch: Partial<Purchase> = {}): Purchase => ({
  at: day(n),
  type: 'ppv',
  amountMinor,
  hour: 23,
  ...patch,
});
const offer = (n: number, isBought: boolean, patch: Partial<Offer> = {}): Offer => ({
  at: day(n),
  amountMinor: 1_100,
  isBought,
  media: ['video'],
  ...patch,
});

describe('isHabit', () => {
  it('says « more often than not » only beyond chance', () => {
    expect(isHabit(6, 7)).toBe(true);
    expect(isHabit(30, 40)).toBe(true);
    for (const [times, total] of [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 5],
      [20, 40],
    ] as const)
      expect(isHabit(times, total)).toBe(false);
  });
});

describe('dayPartOf', () => {
  it('keeps the small hours in the night before', () => {
    expect([0, 5, 6, 11, 12, 17, 18, 22, 23].map(dayPartOf)).toEqual([
      'night',
      'night',
      'morning',
      'morning',
      'afternoon',
      'afternoon',
      'evening',
      'evening',
      'night',
    ]);
  });
});

describe('fanSalesOf', () => {
  it('says nothing of a fan who bought nothing', () => {
    expect(fanSalesOf([], [])).toEqual({
      count: 0,
      prices: null,
      byType: [],
      latest: [],
      offers: { offered: 0, bought: 0 },
      missed: null,
      prefers: null,
      usualTime: null,
    });
  });

  it('counts his purchases, newest first, and what each nature brought', () => {
    const sales = fanSalesOf([purchase(1, 700), purchase(3, 2_000, { type: 'tip' }), purchase(2, 900)], []);
    expect(sales.count).toBe(3);
    expect(sales.prices).toEqual({ min: 700, max: 2_000, average: 1_200 });
    expect(sales.byType).toEqual([
      { type: 'tip', count: 1, amountMinor: 2_000 },
      { type: 'ppv', count: 2, amountMinor: 1_600 },
    ]);
    expect(sales.latest.map((one) => one.amountMinor)).toEqual([2_000, 900, 700]);
    expect(sales.usualTime).toBe('night');
    // Two at the same hour are chance.
    expect(fanSalesOf([purchase(1, 500), purchase(2, 500)], []).usualTime).toBeNull();
  });

  it('guesses no kind for a media read by the key, which says none', () => {
    const unknown = Array.from({ length: 8 }, (_, n) => offer(n + 1, n > 0, { media: ['unknown'] }));
    const sales = fanSalesOf([], unknown);
    expect(sales.offers).toEqual({ offered: 8, bought: 7 });
    expect(sales.missed?.media).toBeNull();
    expect(sales.prefers).toBeNull();
  });

  it('reads what he unlocked, what he left, and the media he takes', () => {
    const offers = [
      ...[1, 2, 3, 4, 5, 6].map((n) => offer(n, true)),
      offer(7, true, { media: ['image'] }),
      offer(8, false, { media: ['image'], amountMinor: 1_300 }),
      offer(4, false),
      // A bundle of two kinds says nothing of the kind he likes.
      offer(9, true, { media: ['image', 'video'] }),
    ];
    const sales = fanSalesOf([], offers);
    expect(sales.offers).toEqual({ offered: 10, bought: 8 });
    expect(sales.missed).toEqual({ at: day(8).toISOString(), amountMinor: 1_300, media: 'image' });
    expect(sales.prefers).toEqual({ media: 'video', bought: 6, of: 7 });
  });
});
