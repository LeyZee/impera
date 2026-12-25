import {
  AgencyTrendSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  type AgencySpan,
  type AgencyTrend,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  agencyInsights,
  agencyReadFrom,
  agencySpan,
  daysBetween,
  type AgencyCreatorRead,
  type StatsDay,
} from '../agency-insights';
import { agencyTrend, aimOf } from '../agency-trend';

// Everything below is invented (ADR 0010).
const LINA = newId(CreatorIdSchema);
const MAYA = newId(CreatorIdSchema);
const ACCOUNT = newId(PlatformAccountIdSchema);
const ZONE = 'Europe/Paris';
/** Wednesday the 11th of November, 15 h in Paris. */
const NOW = new Date('2026-11-11T14:00:00Z');

const sale = (
  day: string,
  gross: number,
  patch: { sales?: number; refunds?: number; currency?: 'USD' } = {},
) => ({
  day,
  platform: 'reveal' as const,
  platformAccountId: ACCOUNT,
  currency: patch.currency ?? ('EUR' as const),
  saleType: 'ppv' as const,
  seller: { kind: 'none' as const },
  sales: patch.sales ?? 1,
  refunds: patch.refunds ?? 0,
  grossInclVatMinor: gross,
  grossExclVatMinor: gross,
  netMinor: gross,
  agencyMinor: 0,
  creatorMinor: gross,
});

const stats = (day: string, fresh: number, account = ACCOUNT): StatsDay => ({
  platformAccountId: account,
  day,
  newSubscribers: fresh,
  unsubscribes: 0,
  activeSubscribers: 10,
  renewals: 0,
  ppvSent: 0,
  ppvPurchased: 0,
  messagesSent: 0,
  messagesReceived: 0,
  readAt: NOW,
});

function creator(
  creatorId: typeof LINA,
  rows: readonly ReturnType<typeof sale>[],
  more: Partial<AgencyCreatorRead> = {},
): AgencyCreatorRead {
  return {
    creatorId,
    name: 'Lina Test',
    totals: { from: '2026-09-01', to: '2026-11-11', rows: [...rows], refundsWithoutSale: 0 },
    hours: [],
    previousHours: [],
    firstPurchases: [],
    fans: [],
    refundsArrived: [],
    refundsWithoutSale: 0,
    objectiveMinor: null,
    registerSince: '2026-09-01',
    stats: [],
    ...more,
  };
}

function trend(
  unit: AgencySpan['unit'] & ('day' | 'week' | 'month'),
  creators: readonly AgencyCreatorRead[],
  more: { at?: string; rate?: { day: string; rateMicros: number } } = {},
): AgencyTrend {
  const asked = agencySpan({ kind: 'calendar', unit, at: more.at }, NOW, ZONE);
  if (asked === null) throw new Error('no span');
  const shared = { ...asked, creators, rate: more.rate ?? null, timeZone: ZONE, now: NOW };
  const insights = agencyInsights({ ...shared, period: null, names: new Map() });
  return AgencyTrendSchema.parse(agencyTrend({ ...shared, insights }));
}

describe('agencyReadFrom', () => {
  it('reads six days before the comparison, and at least the fourteen days drawn', () => {
    expect(agencyReadFrom({ to: '2026-11-11', previousFrom: '2026-10-01' })).toBe('2026-09-25');
    expect(agencyReadFrom({ to: '2026-11-11', previousFrom: '2026-11-10' })).toBe('2026-10-29');
  });
});

describe('agencyTrend (maquette « façon Reveal », 24/12/2026)', () => {
  it('draws the first day of a month over its month, its objective kept', () => {
    const at = new Date('2026-11-01T14:00:00Z');
    const asked = agencySpan({ kind: 'calendar', unit: 'month' }, at, ZONE);
    if (asked === null) throw new Error('no span');
    const creators = [creator(LINA, [sale('2026-11-01', 1_500)], { objectiveMinor: 90_000 })];
    const shared = { ...asked, creators, rate: null, timeZone: ZONE, now: at };
    const insights = agencyInsights({ ...shared, period: null, names: new Map() });
    const first = AgencyTrendSchema.parse(agencyTrend({ ...shared, insights }));
    expect([first.unit, first.slots, first.revenue.steps]).toEqual(['day', 30, [1_500]]);
    expect(first.aim.goalMinor).toBe(90_000);
    expect(first.revenue.projected).toBeNull();
  });

  /** 10 € a day in October, 20 € a day in November up to today. */
  const steady = [
    ...daysBetween('2026-09-20', '2026-10-31').map((day) => sale(day, 1_000)),
    ...daysBetween('2026-11-01', '2026-11-11').map((day) => sale(day, 2_000, { sales: 2 })),
  ];

  it('gives the period so far beside the whole of the one before, compared at the same date', () => {
    const read = trend('month', [creator(LINA, steady)]);
    expect(read).toMatchObject({ unit: 'day', slots: 30, previousEnd: '2026-10-31' });
    expect(read.revenue).toMatchObject({
      total: 22_000,
      previousTotal: 11_000,
      previousWhole: 31_000,
      average: 2_000,
      projected: 60_000,
    });
    expect(read.revenue.steps).toHaveLength(11);
    expect(read.revenue.previousSteps).toHaveLength(31);
    expect(read.sales).toMatchObject({ total: 22, previousTotal: 11, previousWhole: 31, average: 2 });
    expect(read.basket).toMatchObject({ total: 1_000, previousTotal: 1_000, average: 1_000 });
  });

  it('means the last seven days, across the first of the month, and stops at yesterday', () => {
    const { weekly, previousWeekly } = trend('month', [creator(LINA, steady)]).revenue;
    expect(weekly).toHaveLength(10);
    // The 1st: six days at 10 € and one at 20 €; from the 7th, November alone.
    expect(weekly[0]).toBe(Math.round((6 * 1_000 + 2_000) / 7));
    expect(weekly.at(-1)).toBe(2_000);
    expect(previousWeekly).toEqual(Array.from({ length: 10 }, () => 1_000));
  });

  it('weighs the basket by the sales kept, and says none on a day without a sale', () => {
    const { basket, sales } = trend('week', [
      creator(LINA, [
        sale('2026-11-09', 9_000, { sales: 3 }),
        sale('2026-11-11', 1_000, { sales: 2, refunds: 1 }),
      ]),
    ]);
    expect(basket.steps).toEqual([3_000, null, 1_000]);
    expect(basket.total).toBe(2_500);
    expect(basket.weekly).toEqual([3_000, 3_000]);
    expect(sales.steps).toEqual([3, 0, 1]);
  });

  it('never counts a day before the register as a day at zero', () => {
    const young = creator(LINA, [sale('2026-11-03', 7_000)], { registerSince: '2026-11-03' });
    const { revenue } = trend('month', [young]);
    expect(revenue.steps.slice(0, 4)).toEqual([null, null, 7_000, 0]);
    expect(revenue).toMatchObject({ previousTotal: null, previousWhole: null });
    expect(revenue.weekly.slice(0, 4)).toEqual([null, null, 7_000, 3_500]);
  });

  it('counts first purchases by day', () => {
    const { firstPurchases } = trend('week', [
      creator(LINA, [], {
        firstPurchases: [
          { day: '2026-11-03', fans: 4 },
          { day: '2026-11-10', fans: 2 },
        ],
      }),
      creator(MAYA, [], { firstPurchases: [{ day: '2026-11-10', fans: 1 }] }),
    ]);
    expect(firstPurchases).toMatchObject({ total: 3, previousTotal: 4, steps: [0, 3, 0] });
  });

  it('projects counts at the pace of the days read, and a mean never', () => {
    const read = trend('month', [
      creator(LINA, steady, { stats: daysBetween('2026-11-01', '2026-11-10').map((day) => stats(day, 3)) }),
    ]);
    expect([read.sales.projected, read.basket.projected]).toEqual([60, null]);
    // Today's line has not come yet: ten days at three a day.
    expect(read.newSubscribers).toMatchObject({ total: 30, average: 3, projected: 90 });
  });

  it('counts new subscribers only on the days every account was read for', () => {
    const other = newId(PlatformAccountIdSchema);
    const all = daysBetween('2026-11-02', '2026-11-11');
    const both = (last: readonly string[]) =>
      trend('week', [
        creator(LINA, [], { stats: all.map((day) => stats(day, 2)) }),
        creator(MAYA, [], { stats: last.map((day) => stats(day, 1, other)) }),
      ]).newSubscribers;
    expect(both(all)).toMatchObject({ total: 9, previousTotal: 9, steps: [3, 3, 3] });
    // Maya's 10th was not read: the day is unknown, and the week is compared with nothing.
    expect(both(all.filter((day) => day !== '2026-11-10'))).toMatchObject({
      total: 6,
      previousTotal: null,
      steps: [3, null, 3],
    });
    expect(trend('week', [creator(LINA, [])]).newSubscribers).toBeNull();
  });

  it('draws one day hour by hour beside the day compared, whole, refunds off their hour', () => {
    const hour = (at: number, grossMinor: number, refundedMinor = 0) => ({
      isoDay: 3,
      hour: at,
      saleType: 'ppv' as const,
      currency: 'EUR' as const,
      grossMinor,
      refundedMinor,
    });
    const read = trend('day', [
      creator(LINA, [sale('2026-11-11', 1_500), sale('2026-11-10', 5_000)], {
        hours: [hour(9, 2_500, 1_000)],
        previousHours: [hour(9, 1_000), hour(21, 4_000)],
      }),
    ]);
    expect(read).toMatchObject({ unit: 'hour', slots: 24 });
    // 15 h in Paris: sixteen hours begun, compared with yesterday at the same hour.
    expect(read.revenue.steps).toHaveLength(16);
    expect(read.revenue.steps[9]).toBe(1_500);
    expect(read.revenue).toMatchObject({ total: 1_500, previousTotal: 1_000, previousWhole: 5_000 });
    expect(read.revenue.previousSteps).toHaveLength(24);
    expect(read.sales).toMatchObject({ total: 1, previousTotal: null, steps: [] });
    expect(read.revenue.projected).toBeNull();
  });

  it('gives the last fourteen days by creator whatever the period', () => {
    const read = trend('day', [creator(LINA, steady), creator(MAYA, [sale('2026-11-11', 700)])]);
    expect(read.lastDays).toHaveLength(14);
    expect(read.lastDays[0]).toEqual({
      day: '2026-10-29',
      byCreator: [{ creatorId: LINA, revenueMinor: 1_000 }],
    });
    expect(read.lastDays.at(-1)?.byCreator).toHaveLength(2);
  });

  it('leaves dollars out without a rate, in the amounts as in the counts', () => {
    const rows = [sale('2026-11-09', 1_000), sale('2026-11-09', 1_000, { currency: 'USD' })];
    expect(trend('week', [creator(LINA, rows)]).sales.total).toBe(1);
    const paid = trend('week', [creator(LINA, rows)], { rate: { day: '2026-11-08', rateMicros: 1_000_000 } });
    expect([paid.sales.total, paid.revenue.total]).toEqual([2, 2_000]);
  });

  it('holds the whole revenue to the objective only when every creator who sold has one', () => {
    const goal = (objectiveMinor: number | null) =>
      trend('month', [
        creator(LINA, steady, { objectiveMinor: 40_000 }),
        creator(MAYA, [sale('2026-11-02', 500)], { objectiveMinor }),
      ]).aim.goalMinor;
    expect(goal(10_000)).toBe(50_000);
    expect(goal(null)).toBeNull();
  });
});

describe('aimOf', () => {
  const base = { from: '2026-11-01', slots: 30, goalMinor: 50_000 };
  const days = (count: number, each: number) => Array.from({ length: count }, () => each);

  it('says the day the objective is passed at this pace, and what each day left must bring', () => {
    expect(aimOf({ ...base, steps: days(10, 2_000), totalMinor: 20_000 })).toEqual({
      goalMinor: 50_000,
      reachedOn: null,
      expectedOn: '2026-11-25',
      shortMinor: null,
      neededPerDayMinor: 1_500,
    });
  });

  it('says what will be missing when the pace is too slow', () => {
    expect(aimOf({ ...base, steps: days(10, 1_000), totalMinor: 10_000 })).toMatchObject({
      expectedOn: null,
      shortMinor: 20_000,
      neededPerDayMinor: 2_000,
    });
  });

  it('says the day it was passed, and nothing to bring any more', () => {
    expect(aimOf({ ...base, steps: days(10, 10_000), totalMinor: 100_000 })).toMatchObject({
      reachedOn: '2026-11-05',
      expectedOn: null,
      neededPerDayMinor: null,
    });
  });

  it('says no day nor gap on the first day, without a sale, nor once the period is over', () => {
    expect(aimOf({ ...base, steps: [2_000], totalMinor: 2_000 })).toMatchObject({
      expectedOn: null,
      shortMinor: null,
    });
    expect(aimOf({ ...base, steps: days(5, 0), totalMinor: 0 })).toMatchObject({
      expectedOn: null,
      shortMinor: null,
      neededPerDayMinor: 2_000,
    });
    expect(aimOf({ ...base, steps: days(30, 1_000), totalMinor: 30_000 })).toMatchObject({
      shortMinor: 20_000,
      neededPerDayMinor: null,
    });
  });
});
