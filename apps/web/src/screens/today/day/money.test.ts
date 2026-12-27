import type { CreatorEarnings } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { greeting, herMonth, type HerMonth } from './money';

/* Invented amounts (ADR 0010). */
const month = (from: string, to: string, days: readonly (readonly [string, number])[]): CreatorEarnings => {
  const creatorMinor = days.reduce((sum, [, minor]) => sum + minor, 0);
  return {
    period: 'month',
    from,
    to,
    estimated: false,
    latest: false,
    since: '2026-09-01',
    totals: [
      {
        currency: 'EUR',
        sales: days.length,
        refunds: 0,
        grossInclVatMinor: 0,
        grossExclVatMinor: 0,
        netMinor: 0,
        agencyMinor: 0,
        creatorMinor,
        shareOfNetBp: null,
        agencyShareOfNetBp: null,
        shareOfPaidBp: null,
      },
    ],
    days: days.map(([day, minor]) => ({ day, currency: 'EUR', creatorMinor: minor })),
    lines: [],
    linesOmitted: 0,
    refundsWithoutSale: 0,
  };
};
const plain = (text: string | null): string | null => text?.replace(/\s/gu, ' ') ?? null;
const said = (against: HerMonth['against']): string | null =>
  against === null ? null : plain([against.gap, against.text].filter((one) => one !== null).join(' '));

describe('her month on Aujourd’hui (« Le canal »)', () => {
  const november = month('2026-11-01', '2026-11-30', [
    ['2026-11-02', 1000],
    ['2026-11-20', 9000],
  ]);

  it('says the month’s part, today’s and yesterday’s, and the month before at the same day', () => {
    const read = herMonth(
      month('2026-12-01', '2026-12-31', [
        ['2026-12-01', 500],
        ['2026-12-03', 2400],
      ]),
      november,
      '2026-12-03',
    );
    expect(plain(read.total)).toBe('29 €');
    expect(read.facts.map(plain)).toEqual(['24 € aujourd’hui', '0 € hier']);
    expect(said(read.against)).toBe('19 € de plus que novembre au même jour');
    expect(read.against?.up).toBe(true);
    expect([read.unsold, read.slots]).toEqual([false, 31]);
    expect(read.axis).toEqual(['1er déc.', '31 déc.']);
    expect(read.steps.map((step) => step.total)).toEqual([500, 500, 2900]);
    expect(read.before).toEqual([0, 1000, 1000]);
    expect(read.names).toEqual({ now: 'décembre', before: 'novembre' });
  });

  it('keeps one amount in large when she sold in two currencies (recette 25/12)', () => {
    const euros = month('2026-12-01', '2026-12-31', [['2026-12-01', 500]]);
    const dollars = euros.totals.map((total) => ({ ...total, currency: 'USD' as const, creatorMinor: 1200 }));
    const read = herMonth({ ...euros, totals: [...euros.totals, ...dollars] }, november, '2026-12-03');
    expect(plain(read.total)).toBe('5 €');
    expect(plain(read.facts[0] ?? null)).toBe('12 $ ce mois-ci');
    // Her phone keeps the day's facts for Gains, never this one: the amount in large leaves it out.
    expect(plain(read.beside)).toBe('12 $ ce mois-ci');
  });

  it('holds a shorter month’s last total, and elides before a vowel', () => {
    const october = month('2026-10-01', '2026-10-31', [['2026-10-20', 700]]);
    expect(said(herMonth(november, october, '2026-11-30').against)).toContain('qu’octobre');
    const read = herMonth(month('2026-12-01', '2026-12-31', []), november, '2026-12-31');
    expect(read.before).toHaveLength(31);
    expect(read.before?.at(-1)).toBe(10_000);
    expect(said(read.against)).toBe('100 € de moins que novembre au même jour');
  });

  it('compares with nothing when the month before is empty or not read, and says zero', () => {
    const empty = { ...month('2026-12-01', '2026-12-31', []), totals: [] };
    const read = herMonth(empty, null, '2026-12-01');
    expect(plain(read.total)).toBe('0 €');
    expect([read.against, read.before]).toEqual([null, null]);
    expect([read.unsold, read.facts]).toEqual([true, []]);
  });

  it('reads yesterday in the month before on a first of the month, and says nothing of it when not read', () => {
    const december = month('2026-12-01', '2026-12-31', [['2026-12-01', 500]]);
    const eve = month('2026-11-01', '2026-11-30', [['2026-11-30', 700]]);
    expect(herMonth(december, eve, '2026-12-01').facts.map(plain)).toEqual(['5 € aujourd’hui', '7 € hier']);
    expect(herMonth(december, null, '2026-12-01').facts.map(plain)).toEqual(['5 € aujourd’hui']);
  });

  it('compares with no month her register covers only in part', () => {
    const december = month('2026-12-01', '2026-12-31', [['2026-12-01', 500]]);
    const read = herMonth({ ...december, since: '2026-11-02' }, november, '2026-12-03');
    expect([said(read.against), read.before]).toEqual(['Lu depuis le 2 nov., pas de comparaison', null]);
    expect(herMonth({ ...december, since: '2026-11-01' }, november, '2026-12-03').before).not.toBeNull();
  });

  it('greets her by her first name, by the hour', () => {
    expect(greeting('Lina Test', 9)).toBe('Bonjour Lina');
    expect(greeting('Lina Test', 22)).toBe('Bonsoir Lina');
    expect(greeting(' ', 12)).toBe('Bonjour');
  });
});
