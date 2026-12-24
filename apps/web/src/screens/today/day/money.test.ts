import type { CreatorEarnings } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { greeting, herMonth } from './money';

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

describe('her month on Aujourd’hui (« Le canal »)', () => {
  const november = month('2026-11-01', '2026-11-30', [
    ['2026-11-02', 1000],
    ['2026-11-20', 9000],
  ]);

  it('says today’s part, the month’s, and the month before at the same day', () => {
    const read = herMonth(
      month('2026-12-01', '2026-12-31', [
        ['2026-12-01', 500],
        ['2026-12-03', 2400],
      ]),
      november,
      '2026-12-03',
    );
    expect(plain(read.today)).toBe('24 €');
    expect(plain(read.month)).toBe('29 € ce mois-ci');
    expect(plain(read.against)).toBe('19 € de plus que novembre au même jour');
    expect(read.steps.map((step) => step.total)).toEqual([500, 500, 2900]);
    expect(read.before).toEqual([0, 1000, 1000]);
    expect(read.names).toEqual({ now: 'décembre', before: 'novembre' });
  });

  it('holds a shorter month’s last total, and elides before a vowel', () => {
    const october = month('2026-10-01', '2026-10-31', [['2026-10-20', 700]]);
    expect(herMonth(november, october, '2026-11-30').against).toContain('qu’octobre');
    const read = herMonth(month('2026-12-01', '2026-12-31', []), november, '2026-12-31');
    expect(read.before).toHaveLength(31);
    expect(read.before?.at(-1)).toBe(10_000);
    expect(plain(read.against)).toBe('100 € de moins que novembre au même jour');
  });

  it('compares with nothing when the month before is empty or not read, and says zero', () => {
    const empty = { ...month('2026-12-01', '2026-12-31', []), totals: [] };
    const read = herMonth(empty, null, '2026-12-01');
    expect(plain(read.today)).toBe('0 €');
    expect([read.against, read.before]).toEqual([null, null]);
    expect(read.axis).toHaveLength(1);
  });

  it('compares with no month her register covers only in part', () => {
    const december = month('2026-12-01', '2026-12-31', [['2026-12-01', 500]]);
    const read = herMonth({ ...december, since: '2026-11-02' }, november, '2026-12-03');
    expect([read.against, read.before]).toEqual(['Lu depuis le 2 nov., pas de comparaison', null]);
    expect(herMonth({ ...december, since: '2026-11-01' }, november, '2026-12-03').before).not.toBeNull();
  });

  it('greets her by her first name, by the hour', () => {
    expect(greeting('Lina Test', 9)).toBe('Bonjour Lina');
    expect(greeting('Lina Test', 22)).toBe('Bonsoir Lina');
    expect(greeting(' ', 12)).toBe('Bonjour');
  });
});
