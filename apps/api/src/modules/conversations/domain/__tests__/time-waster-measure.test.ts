import { describe, expect, it } from 'vitest';

import { compareTimeWasterGroups, type TimeWasterEntry } from '../time-waster-measure';

// Invented values: the agency's own are entered in the CRM, never written in the repository.
const MEASURE = { controlPercent: 30, minFansPerGroup: 2, stopPoints: 7, goneAfterDays: 9 };
const NOW = new Date('2026-12-10T12:00:00Z');
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
const after = (from: Date, days: number) => new Date(from.getTime() + days * DAY);

const entry = (over: Partial<TimeWasterEntry> & { enteredAt: Date }): TimeWasterEntry => ({
  group: 'treated',
  firstPurchaseAt: null,
  revenue60Minor: 0,
  lastMessageInMonthAt: after(over.enteredAt, 29),
  aiCost30MicroUsd: 0,
  ...over,
});

describe('compareTimeWasterGroups (ADR 0135 § E)', () => {
  it('counts first purchases only over the fans who lived the days since entering', () => {
    const old = daysAgo(40);
    const recent = daysAgo(10);
    const result = compareTimeWasterGroups(
      [
        entry({ enteredAt: old, firstPurchaseAt: after(old, 5) }),
        entry({ enteredAt: old, firstPurchaseAt: after(old, 20) }),
        entry({ enteredAt: old }),
        entry({ enteredAt: recent }),
      ],
      MEASURE,
      NOW,
    );
    expect(result.treated.fans).toBe(4);
    // Seven days: four lived them, one bought within. Thirty: three lived them, two bought.
    expect(result.treated.firstPurchase7).toBe(25);
    expect(result.treated.firstPurchase30).toBe(66.7);
    expect(result.treated.daysToFirstPurchase).toBe(12.5);
    expect(result.control.fans).toBe(0);
    expect(result.control.firstPurchase7).toBeNull();
  });

  it('counts him gone when he did not write in the last days of his month', () => {
    const enteredAt = daysAgo(35);
    const result = compareTimeWasterGroups(
      [
        entry({ enteredAt, lastMessageInMonthAt: after(enteredAt, 25) }),
        entry({ enteredAt, lastMessageInMonthAt: after(enteredAt, 10) }),
        entry({ enteredAt, lastMessageInMonthAt: null }),
        entry({ enteredAt: daysAgo(3), lastMessageInMonthAt: null }),
      ],
      MEASURE,
      NOW,
    );
    // The fan of three days is not past his month: not counted.
    expect(result.treated.gone30).toBe(66.7);
  });

  it('reads revenue and the AI over the fans past their 60 and 30 days', () => {
    const result = compareTimeWasterGroups(
      [
        entry({ enteredAt: daysAgo(61), revenue60Minor: 3000, aiCost30MicroUsd: 400 }),
        entry({ enteredAt: daysAgo(31), revenue60Minor: 9999, aiCost30MicroUsd: 200 }),
      ],
      MEASURE,
      NOW,
    );
    expect(result.treated.revenuePerFan60).toBe(3000);
    expect(result.treated.aiCostPerFan30MicroUsd).toBe(300);
  });

  it('reads nothing and stops nothing under the fans asked for per group', () => {
    const enteredAt = daysAgo(31);
    const result = compareTimeWasterGroups(
      [
        entry({ enteredAt, lastMessageInMonthAt: null }),
        entry({ enteredAt, lastMessageInMonthAt: null }),
        entry({ enteredAt, group: 'control' }),
      ],
      MEASURE,
      NOW,
    );
    expect(result.enough).toBe(false);
    expect(result.stop).toBe(false);
  });

  it('stops when the treated lose more fans than the control by more than the points allowed', () => {
    const enteredAt = daysAgo(31);
    const gone = { enteredAt, lastMessageInMonthAt: null };
    const stays = { enteredAt };
    const lost = compareTimeWasterGroups(
      [
        entry(gone),
        entry(stays),
        entry({ ...stays, group: 'control' }),
        entry({ ...stays, group: 'control' }),
      ],
      MEASURE,
      NOW,
    );
    expect(lost.enough).toBe(true);
    expect(lost.stop).toBe(true);
    const even = compareTimeWasterGroups(
      [
        entry(gone),
        entry(stays),
        entry({ ...gone, group: 'control' }),
        entry({ ...stays, group: 'control' }),
      ],
      MEASURE,
      NOW,
    );
    expect(even.stop).toBe(false);
  });
});
