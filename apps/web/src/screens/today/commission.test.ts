import { MyFiguresSchema, PayPeriodSchema, type MyFigures } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { commissionRead } from './commission';

import { NOV1, statementOf, THEO, tierSetOf } from '@/test/pay';

/* Invented figures only (ADR 0010): Théo's fortnight on the 5th of November. */
const figures: MyFigures = MyFiguresSchema.parse({
  period: NOV1,
  today: '2026-11-05',
  timeZone: 'Africa/Porto-Novo',
  days: [
    { day: '2026-11-02', sales: 2, refunds: 0, reports: 0, nets: [{ currency: 'EUR', netMinor: 6_000 }] },
    { day: '2026-11-05', sales: 1, refunds: 0, reports: 0, nets: [{ currency: 'EUR', netMinor: 2_000 }] },
  ],
  nets: [{ currency: 'EUR', netMinor: 8_000 }],
  previous: { period: '2026-10-16', days: [], toDateNets: [{ currency: 'EUR', netMinor: 10_000 }] },
  hours: { since: '2026-09-10', sales: 3, enough: false, cells: [] },
  records: { bestDay: null, bestPeriod: null },
  kinds: { items: [], untyped: 0 },
});
const plain = statementOf(THEO, NOV1);
const earned = plain.lines.reduce((sum, line) => sum + line.commissionMinor, 0);

const read = (over: Partial<Parameters<typeof commissionRead>[0]> = {}): ReturnType<typeof commissionRead> =>
  commissionRead({
    period: PayPeriodSchema.parse(NOV1),
    today: '2026-11-05',
    statement: plain,
    figures,
    waiting: [],
    comingMinor: null,
    declared: [],
    tiers: [],
    ...over,
  });
const facts = (one: ReturnType<typeof commissionRead>): string[] =>
  one.facts.map((fact) => fact.replace(/[\u00a0\u202f]/gu, ' '));

describe('the commission a chatter’s Aujourd’hui lights', () => {
  it('is his statement’s, placed on the days he sold', () => {
    const one = read();
    expect(earned).toBeGreaterThan(0);
    expect(one.totalMinor).toBe(earned);
    expect(one.slots).toBe(15);
    expect(one.steps.map((step) => step.total)).toEqual([
      0,
      Math.round(earned * 0.75),
      Math.round(earned * 0.75),
      Math.round(earned * 0.75),
      earned,
    ]);
    expect(one.change).not.toBeNull();
    expect(facts(one)).toContain('Estimée, avant validation');
  });

  it('counts what waits with it, and compares nothing while half of the fortnight waits', () => {
    const one = read({ waiting: [{ day: '2026-11-04', grossMinor: 10_000 }], comingMinor: 1_500 });
    expect(one.totalMinor).toBe(earned + 1_500);
    expect(one.steps[3]?.total).toBe(Math.round(earned * 0.75) + 1_500);
    expect(one.change).toBeNull();
  });

  it('says the gross declared when the server cannot say what it brings', () => {
    const one = read({
      waiting: [{ day: '2026-11-04', grossMinor: 46_916 }],
      declared: [
        {
          currency: 'EUR',
          validatedMinor: 0,
          waitingMinor: 46_916,
          sentBackMinor: 0,
          validated: 0,
          waiting: 1,
          sentBack: 0,
        },
      ],
    });
    expect(one.totalMinor).toBe(earned);
    expect(facts(one)).toContain('469,16 € de ventes déclarées à valider en plus');
  });

  it('says what a prime adds apart from it', () => {
    const one = read({ statement: statementOf(THEO, NOV1, { bonusesMinor: 3_000 }) });
    expect(facts(one).some((fact) => fact.startsWith('En plus') && fact.includes('30,00 €'))).toBe(true);
  });

  it('says how far the next tier is, and none to whom pay gives none', () => {
    const statement = statementOf(THEO, NOV1, { netMinor: 75_000 });
    const tiers = tierSetOf(1, NOV1).tiers;
    expect(facts(read({ statement, tiers }))).toContain('Palier Argent : encore 250,00 € de net');
    expect(facts(read({ statement })).join(' ')).not.toContain('Palier');
  });

  it('lights nothing at zero, and says nothing about it', () => {
    const one = read({ statement: undefined, figures: undefined });
    expect(one.totalMinor).toBe(0);
    expect(one.facts).toEqual([]);
    expect(one.steps.every((step) => step.total === 0)).toBe(true);
  });
});
