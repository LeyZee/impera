import { describe, expect, it } from 'vitest';

import {
  estimateNextPayout,
  payoutOpensOn,
  payoutReadsFrom,
  payoutRuleOf,
  type PayoutRule,
} from '../next-payout';
import type { SaleDayLine } from '../sale-days';

// Everything below is invented (ADR 0010); the rule itself is the platform's public guide.
const RULE: PayoutRule = { daysOfMonth: [1, 14], holdDays: 15, minimumMinor: 10_000 };

const line = (id: string, day: string, agency: number, event: SaleDayLine['event'] = 'sale') => ({
  platformSaleId: id,
  event,
  occurredAt: new Date(`${day}T12:00:00.000Z`),
  grossInclVat: agency * 4,
  grossExclVat: agency * 3,
  net: agency * 2,
  agency,
  creator: agency,
});
const sale = (id: string, day: string, agency: number) => line(id, day, agency);
const refund = (id: string, day: string, agency: number) => line(id, day, agency, 'refund');

const estimate = (today: string, lines: readonly SaleDayLine[], asked: readonly string[] | null = []) =>
  estimateNextPayout(
    { today, timeZone: 'Europe/Paris', lines, askedRefunds: asked === null ? null : new Set(asked) },
    RULE,
  );

/** The 14 December's transfer, gone: a sale well above the minimum. */
const PAID = sale('paid', '2026-11-21', 30_000);

describe('next payout (ADR 0204)', () => {
  it('holds Reveal’s public rule, and none for a platform that never told its own', () => {
    expect(payoutRuleOf('reveal')).toEqual(RULE);
    expect(payoutRuleOf('onlyfans')).toBeNull();
  });

  it('pays the sales of fifteen days or more, from the last transfer’s to the next one’s', () => {
    const next = estimate('2026-12-24', [
      PAID,
      sale('last-paid', '2026-11-29', 1_000),
      sale('first', '2026-11-30', 20_000),
      sale('last', '2026-12-17', 5_000),
      sale('waits', '2026-12-18', 700),
    ]);
    expect(next).toMatchObject({
      on: '2027-01-01',
      previousOn: '2026-12-14',
      amountMinor: 25_000,
      deferred: false,
      vatMinor: 5_000,
      sales: { count: 2, amountMinor: 25_000, from: '2026-11-30', to: '2026-12-17' },
      salesUntil: '2026-12-17',
      complete: true,
      following: { on: '2027-01-14', from: '2026-12-18', amountMinor: 700 },
    });
  });

  it('says the window is still filling until its last day of sale is over', () => {
    expect(estimate('2026-12-17', [PAID]).complete).toBe(false);
    expect(estimate('2026-12-18', [PAID]).complete).toBe(true);
  });

  it('places a sale on its day in the platform’s zone', () => {
    const late = { ...sale('late', '2026-12-17', 900), occurredAt: new Date('2026-12-17T23:30:00.000Z') };
    expect(estimate('2026-12-24', [PAID, late]).following.amountMinor).toBe(900);
  });

  it('takes off, each apart, what was refunded before, is being decided, or was refunded once paid', () => {
    const next = estimate(
      '2026-12-24',
      [
        PAID,
        sale('kept', '2026-12-01', 40_000),
        sale('refunded', '2026-12-02', 1_800),
        refund('refunded', '2026-12-10', 1_800),
        sale('asked', '2026-12-03', 800),
        sale('paid-back', '2026-11-22', 1_200),
        refund('paid-back', '2026-12-20', 1_200),
        sale('asked-later', '2026-12-20', 500),
      ],
      ['asked', 'asked-later'],
    );
    expect(next.sales).toMatchObject({ count: 3, amountMinor: 42_600 });
    expect(next.refundedBefore).toEqual({ count: 1, amountMinor: 1_800 });
    expect(next.refundAsked).toEqual({ count: 1, amountMinor: 800 });
    expect(next.refundedAfter).toEqual({ count: 1, amountMinor: 1_200, saleDay: '2026-11-22' });
    expect(next.amountMinor).toBe(38_800);
    expect(next.following.amountMinor).toBe(0);
  });

  it('leaves alone a refund an earlier transfer already took, and one of the transfer’s own day', () => {
    const lines = [
      sale('older', '2026-11-05', 30_000),
      refund('older', '2026-12-05', 30_000),
      sale('big', '2026-11-20', 90_000),
      sale('kept', '2026-12-01', 40_000),
      refund('kept', '2027-01-01', 40_000),
    ];
    const next = estimate('2027-01-01', lines);
    expect(next.on).toBe('2027-01-01');
    expect(next.amountMinor).toBe(40_000);
    expect(estimate('2027-01-02', lines).refundedAfter.amountMinor).toBe(40_000);
  });

  it('takes a refund of a sale older than what was read as one of a paid sale, its day unknown', () => {
    const next = estimate('2026-12-24', [
      PAID,
      sale('kept', '2026-12-01', 40_000),
      refund('ancient', '2026-12-20', 900),
    ]);
    expect(next.refundedAfter).toEqual({ count: 1, amountMinor: 900, saleDay: null });
  });

  it('puts an amount under the minimum with the next one, and says what waits', () => {
    const lines = [
      sale('gone', '2026-11-10', 50_000), // 1 December
      sale('small', '2026-11-21', 4_000), // under the minimum on 14 December
      sale('more', '2026-12-05', 3_000),
    ];
    const next = estimate('2026-12-24', lines);
    expect(next).toMatchObject({
      previousOn: '2026-12-01',
      amountMinor: 7_000,
      deferred: true,
      sales: { count: 2, from: '2026-11-21', to: '2026-12-05' },
    });
    expect(estimate('2026-12-24', [...lines, sale('enough', '2026-12-10', 3_000)])).toMatchObject({
      amountMinor: 10_000,
      deferred: false,
    });
  });

  it('can owe the platform: refunds of paid sales above the new ones', () => {
    const next = estimate('2026-12-24', [PAID, refund('paid', '2026-12-20', 30_000)]);
    expect(next).toMatchObject({ amountMinor: -30_000, deferred: true, vatMinor: 0 });
  });

  it('names no last transfer when none reached the minimum in what was read', () => {
    expect(estimate('2026-12-24', [sale('small', '2026-12-01', 500)]).previousOn).toBeNull();
    expect(estimate('2026-12-24', []).sales).toEqual({ count: 0, amountMinor: 0, from: null, to: null });
  });

  it('says it when the refunds being decided could not be read', () => {
    expect(estimate('2026-12-24', [PAID], null).refundAsked).toBeNull();
  });

  it('opens where the last transfer that left stopped', () => {
    const opens = (lines: readonly SaleDayLine[]) =>
      payoutOpensOn({ today: '2026-12-24', timeZone: 'Europe/Paris', lines }, RULE);
    expect(opens([PAID])).toBe('2026-11-30');
    // The 14 December's was under the minimum: its sales still wait.
    expect(opens([sale('gone', '2026-11-10', 50_000), sale('small', '2026-11-21', 4_000)])).toBe(
      '2026-11-17',
    );
  });

  it('reads the register from six transfers back', () => {
    // 1 October is the sixth transfer before 1 January: the first day of sale it paid.
    expect(payoutReadsFrom('2026-12-24', RULE)).toBe('2026-09-17');
  });
});
