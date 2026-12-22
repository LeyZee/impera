import {
  AgencyInsightsSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  type SaleSeller,
  type SalesTotalsRow,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  agencyInsights,
  agencyTransferVat,
  agencyRange,
  agencySpan,
  objectivesOf,
  periodAround,
  subscribersOf,
  type AgencyCreatorRead,
  type StatsDay,
} from '../agency-insights';

// Everything below is invented (ADR 0010).
const LINA = newId(CreatorIdSchema);
const MAYA = newId(CreatorIdSchema);
const ACCOUNT = newId(PlatformAccountIdSchema);
const THEO = newId(TeamMemberIdSchema);
const NAMES = new Map([[THEO, 'Théo']]);
const theo: SaleSeller = { kind: 'member', memberId: THEO };
const RANGE = { from: '2026-11-04', to: '2026-11-06', previousFrom: '2026-11-01', previousTo: '2026-11-03' };
const SPAN = {
  unit: 'rolling',
  partial: false,
  end: RANGE.to,
  compare: 'previous',
  today: RANGE.to,
} as const;

function row(patch: Partial<SalesTotalsRow> = {}): SalesTotalsRow {
  return {
    day: '2026-11-05',
    platform: 'reveal',
    platformAccountId: ACCOUNT,
    currency: 'EUR',
    saleType: 'ppv',
    seller: theo,
    sales: 1,
    refunds: 0,
    grossInclVatMinor: 1200,
    grossExclVatMinor: 1000,
    netMinor: 800,
    agencyMinor: 300,
    creatorMinor: 500,
    ...patch,
  };
}

function creator(
  creatorId: typeof LINA,
  name: string,
  rows: readonly SalesTotalsRow[],
  more: Partial<AgencyCreatorRead> = {},
): AgencyCreatorRead {
  return {
    creatorId,
    name,
    totals: { from: RANGE.previousFrom, to: RANGE.to, rows: [...rows], refundsWithoutSale: 0 },
    hours: [],
    fans: [],
    refunds: [],
    refundsArrived: [],
    refundsWithoutSale: 0,
    objectiveMinor: null,
    registerSince: null,
    stats: [],
    ...more,
  };
}

const insights = (
  creators: readonly AgencyCreatorRead[],
  rate: { day: string; rateMicros: number } | null = null,
) =>
  AgencyInsightsSchema.parse(
    agencyInsights({
      period: 'week',
      span: SPAN,
      range: RANGE,
      creators,
      names: NAMES,
      rate,
      timeZone: 'Europe/Paris',
      now: new Date('2026-11-06T22:30:00Z'),
    }),
  );

describe('agencySpan (ADR 0146)', () => {
  // The 16th of November, 23h45 in Paris.
  const now = new Date('2026-11-16T22:45:00Z');
  const zone = 'Europe/Paris';

  it('finds the day, the week from Monday and the calendar month around a day', () => {
    expect(periodAround('day', '2026-11-16')).toEqual({ from: '2026-11-16', to: '2026-11-16' });
    expect(periodAround('week', '2026-11-16')).toEqual({ from: '2026-11-16', to: '2026-11-22' });
    expect(periodAround('week', '2026-11-15')).toEqual({ from: '2026-11-09', to: '2026-11-15' });
    expect(periodAround('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(periodAround('month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('reads the month running up to today and compares it on as many days of the month before', () => {
    expect(agencySpan({ kind: 'calendar', unit: 'month' }, now, zone)).toEqual({
      range: { from: '2026-11-01', to: '2026-11-16', previousFrom: '2026-10-01', previousTo: '2026-10-16' },
      span: { unit: 'month', partial: true, end: '2026-11-30', compare: 'previous', today: '2026-11-16' },
    });
  });

  it('compares a whole month with the whole month before, whatever their lengths', () => {
    expect(agencySpan({ kind: 'calendar', unit: 'month', at: '2026-03-04' }, now, zone)?.range).toEqual({
      from: '2026-03-01',
      to: '2026-03-31',
      previousFrom: '2026-02-01',
      previousTo: '2026-02-28',
    });
  });

  it('compares with the month chosen, cut at as many days, never past its own end', () => {
    expect(agencySpan({ kind: 'calendar', unit: 'month', compareAt: '2025-11-20' }, now, zone)).toMatchObject(
      {
        range: { previousFrom: '2025-11-01', previousTo: '2025-11-16' },
        span: { compare: 'chosen' },
      },
    );
    // The 31st of March read whole, compared with February: its 28 days.
    expect(
      agencySpan(
        { kind: 'calendar', unit: 'month', at: '2027-03-31', compareAt: '2027-02-01' },
        new Date('2027-03-31T12:00:00Z'),
        zone,
      )?.range,
    ).toMatchObject({ previousFrom: '2027-02-01', previousTo: '2027-02-28' });
  });

  it('never reads a day to come and refuses a comparison that does not end before', () => {
    expect(agencySpan({ kind: 'calendar', unit: 'day', at: '2026-12-01' }, now, zone)?.range).toEqual({
      from: '2026-11-16',
      to: '2026-11-16',
      previousFrom: '2026-11-15',
      previousTo: '2026-11-15',
    });
    expect(agencySpan({ kind: 'calendar', unit: 'week', compareAt: '2026-11-17' }, now, zone)).toBeNull();
    expect(agencySpan({ kind: 'calendar', unit: 'month', compareAt: '2026-11-02' }, now, zone)).toBeNull();
  });

  it('cuts the week running at today, compared on as many days of the week before', () => {
    expect(agencySpan({ kind: 'calendar', unit: 'week', at: '2026-11-12' }, now, zone)?.range).toEqual({
      from: '2026-11-09',
      to: '2026-11-15',
      previousFrom: '2026-11-02',
      previousTo: '2026-11-08',
    });
    expect(
      agencySpan({ kind: 'calendar', unit: 'week' }, new Date('2026-11-18T10:00:00Z'), zone)?.range,
    ).toEqual({ from: '2026-11-16', to: '2026-11-18', previousFrom: '2026-11-09', previousTo: '2026-11-11' });
  });

  it('puts the days chosen against as many days just before, or from the first day chosen', () => {
    expect(agencySpan({ kind: 'custom', from: '2026-10-10', to: '2026-10-19' }, now, zone)).toEqual({
      range: { from: '2026-10-10', to: '2026-10-19', previousFrom: '2026-09-30', previousTo: '2026-10-09' },
      span: { unit: 'custom', partial: false, end: '2026-10-19', compare: 'previous', today: '2026-11-16' },
    });
    expect(
      agencySpan({ kind: 'custom', from: '2026-10-10', to: '2026-10-19', compareAt: '2026-08-01' }, now, zone)
        ?.range,
    ).toMatchObject({ previousFrom: '2026-08-01', previousTo: '2026-08-10' });
  });

  it('keeps the rolling days of the older form', () => {
    expect(agencySpan({ kind: 'rolling', period: 'quarter' }, now, zone)).toMatchObject({
      range: { from: '2026-08-19', to: '2026-11-16' },
      span: { unit: 'rolling', partial: false, compare: 'previous' },
    });
  });
});

describe('agencyRange', () => {
  it('counts today in, and puts the period of the same length just before', () => {
    const now = new Date('2026-11-06T22:30:00Z'); // 23h30 in Paris
    expect(agencyRange('week', now, 'Europe/Paris')).toEqual({
      from: '2026-10-31',
      to: '2026-11-06',
      previousFrom: '2026-10-24',
      previousTo: '2026-10-30',
    });
    expect(agencyRange('day', new Date('2026-11-06T23:30:00Z'), 'Europe/Paris')).toEqual({
      from: '2026-11-07',
      to: '2026-11-07',
      previousFrom: '2026-11-06',
      previousTo: '2026-11-06',
    });
    expect(agencyRange('quarter', now, 'Europe/Paris').from).toBe('2026-08-09');
  });
});

describe('agencyInsights', () => {
  it('splits the totals between the period and the one before, as the register summed them', () => {
    const result = insights([
      creator(LINA, 'Lina', [
        row(),
        row({
          day: '2026-11-06',
          saleType: 'subscription',
          grossInclVatMinor: 1000,
          grossExclVatMinor: 900,
          netMinor: 800,
          agencyMinor: 400,
          creatorMinor: 400,
        }),
        row({
          day: '2026-11-02',
          grossInclVatMinor: 500,
          netMinor: 400,
          agencyMinor: 100,
          creatorMinor: 300,
        }),
        // Before the previous period: in no figure.
        row({ day: '2026-10-20', grossInclVatMinor: 99_999 }),
      ]),
    ]);
    expect(result.totals.current).toEqual({
      revenueMinor: 2200,
      revenueExclVatMinor: 1900,
      netMinor: 1600,
      agencyMinor: 700,
      creatorMinor: 900,
      agencyTransferVatMinor: 140,
      sales: 2,
      refunds: 0,
    });
    expect(result.totals.previous.revenueMinor).toBe(500);
    expect(result.days.map((one) => [one.day, one.revenueMinor])).toEqual([
      ['2026-11-04', 0],
      ['2026-11-05', 1200],
      ['2026-11-06', 1000],
    ]);
  });

  it('gives every day of the comparison its revenue, and the registers’ first day (ADR 0146 § 4, § 5)', () => {
    const result = insights([
      creator(LINA, 'Lina', [row({ day: '2026-11-02', grossInclVatMinor: 700 }), row()], {
        registerSince: '2026-10-20',
      }),
      creator(MAYA, 'Maya', [], { registerSince: '2026-10-05' }),
    ]);
    expect(result.previousDays).toEqual([
      { day: '2026-11-01', revenueMinor: 0 },
      { day: '2026-11-02', revenueMinor: 700 },
      { day: '2026-11-03', revenueMinor: 0 },
    ]);
    expect(result.registerSince).toBe('2026-10-05');
    expect(insights([creator(LINA, 'Lina', [])]).registerSince).toBeNull();
  });

  it("estimates the VAT added to the agency's transfers on its part alone, never on a part at zero (ADR 0106)", () => {
    expect(agencyTransferVat(10_000)).toBe(2_000);
    // A fifth of a cent rounds down, three fifths up.
    expect(agencyTransferVat(1)).toBe(0);
    expect(agencyTransferVat(3)).toBe(1);
    expect(agencyTransferVat(0)).toBe(0);
    expect(agencyTransferVat(-500)).toBe(0);
    const result = insights([
      creator(LINA, 'Lina', [row({ day: '2026-11-06', netMinor: 800, agencyMinor: 300, creatorMinor: 500 })]),
    ]);
    expect(result.totals.current.agencyTransferVatMinor).toBe(60);
    expect(result.byCreator[0]?.agencyTransferVatMinor).toBe(60);
  });

  it('groups a subscription with its renewals, keeps the kinds in their fixed order and their previous revenue', () => {
    const result = insights([
      creator(LINA, 'Lina', [
        row({ saleType: 'tip', grossInclVatMinor: 300 }),
        row({ saleType: 'renewal', grossInclVatMinor: 900 }),
        row({ saleType: 'subscription', grossInclVatMinor: 1000 }),
        row({ day: '2026-11-02', saleType: 'ppv', grossInclVatMinor: 700 }),
      ]),
    ]);
    expect(result.kinds).toEqual([
      { kind: 'subscriptions', revenueMinor: 1900, sales: 2, previousRevenueMinor: 0 },
      { kind: 'ppv', revenueMinor: 0, sales: 0, previousRevenueMinor: 700 },
      { kind: 'tips', revenueMinor: 300, sales: 1, previousRevenueMinor: 0 },
    ]);
  });

  it('ranks sellers and creators by revenue, names members, a refund taken off its sale', () => {
    const result = insights([
      creator(LINA, 'Lina', [row(), row({ seller: { kind: 'agent' }, grossInclVatMinor: 3000 })]),
      creator(MAYA, 'Maya', [
        row({ seller: { kind: 'none' }, grossInclVatMinor: 5000 }),
        row({
          seller: theo,
          sales: 0,
          refunds: 1,
          grossInclVatMinor: -1200,
          netMinor: -800,
          agencyMinor: -300,
          creatorMinor: -500,
        }),
      ]),
    ]);
    expect(result.sellers.map((one) => [one.seller, one.sales, one.refunds, one.revenueMinor])).toEqual([
      [{ kind: 'none' }, 1, 0, 5000],
      [{ kind: 'agent' }, 1, 0, 3000],
      [{ kind: 'member', memberId: THEO, name: 'Théo' }, 1, 1, 0],
    ]);
    expect(result.byCreator.map((one) => [one.creatorId, one.revenueMinor])).toEqual([
      [LINA, 4200],
      [MAYA, 3800],
    ]);
    expect(result.days.find((one) => one.day === '2026-11-05')?.byCreator).toEqual([
      { creatorId: LINA, revenueMinor: 4200 },
      { creatorId: MAYA, revenueMinor: 3800 },
    ]);
  });

  it('gives each day its two parts, a refund on its sale’s day, adding up to the period’s to the cent', () => {
    const result = insights([
      creator(LINA, 'Lina', [
        row({ day: '2026-11-04', agencyMinor: 301, creatorMinor: 499 }),
        row({ day: '2026-11-05' }),
        // The refund of a sale of the 5th, on the 5th as its revenue (the register dates it on its sale).
        row({
          day: '2026-11-05',
          sales: 0,
          refunds: 1,
          grossInclVatMinor: -1200,
          grossExclVatMinor: -1000,
          netMinor: -800,
          agencyMinor: -300,
          creatorMinor: -500,
        }),
        // Before the period: never on its days.
        row({ day: '2026-11-02', agencyMinor: 7_777, creatorMinor: 8_888 }),
      ]),
      creator(MAYA, 'Maya', [row({ day: '2026-11-06', agencyMinor: 123, creatorMinor: 677 })]),
    ]);
    expect(result.days.map((one) => [one.day, one.agencyMinor, one.creatorMinor])).toEqual([
      ['2026-11-04', 301, 499],
      ['2026-11-05', 0, 0],
      ['2026-11-06', 123, 677],
    ]);
    const sum = (key: 'agencyMinor' | 'creatorMinor'): number =>
      result.days.reduce((total, one) => total + one[key], 0);
    expect(sum('agencyMinor')).toBe(result.totals.current.agencyMinor);
    expect(sum('creatorMinor')).toBe(result.totals.current.creatorMinor);
  });

  it('rounds each day’s dollars on their own: the days stay within a cent a day of the period’s parts', () => {
    const dollars = (day: string) =>
      row({ day, currency: 'USD', grossInclVatMinor: 3, netMinor: 3, agencyMinor: 1, creatorMinor: 1 });
    const result = insights(
      [creator(LINA, 'Lina', [dollars('2026-11-04'), dollars('2026-11-05'), dollars('2026-11-06')])],
      { day: '2026-11-05', rateMicros: 900_000 },
    );
    const sum = result.days.reduce((total, one) => total + one.agencyMinor, 0);
    expect(Math.abs(sum - result.totals.current.agencyMinor)).toBeLessThanOrEqual(result.days.length);
  });

  it('puts the sales on their hour, Monday first', () => {
    const result = insights([
      creator(LINA, 'Lina', [], {
        hours: [
          { isoDay: 1, hour: 21, saleType: 'ppv', currency: 'EUR', grossMinor: 1500, refundedMinor: 0 },
          { isoDay: 7, hour: 0, saleType: 'tip', currency: 'EUR', grossMinor: 200, refundedMinor: 0 },
        ],
      }),
      creator(MAYA, 'Maya', [], {
        hours: [{ isoDay: 1, hour: 21, saleType: 'ppv', currency: 'EUR', grossMinor: 500, refundedMinor: 0 }],
      }),
    ]);
    expect(result.hours[0]?.[21]).toBe(2000);
    expect(result.hours[6]?.[0]).toBe(200);
    // A week has no hour-by-hour chart.
    expect(result.hourly).toEqual([]);
  });

  it('splits one day hour by hour, by creator and by kind', () => {
    const result = AgencyInsightsSchema.parse(
      agencyInsights({
        period: 'day',
        span: { ...SPAN, end: '2026-11-05', today: '2026-11-05' },
        range: { from: '2026-11-05', to: '2026-11-05', previousFrom: '2026-11-04', previousTo: '2026-11-04' },
        creators: [
          creator(LINA, 'Lina', [], {
            hours: [
              { isoDay: 4, hour: 21, saleType: 'ppv', currency: 'EUR', grossMinor: 1500, refundedMinor: 0 },
              { isoDay: 4, hour: 21, saleType: 'tip', currency: 'EUR', grossMinor: 300, refundedMinor: 0 },
            ],
          }),
          creator(MAYA, 'Maya', [], {
            hours: [
              { isoDay: 4, hour: 21, saleType: 'ppv', currency: 'EUR', grossMinor: 500, refundedMinor: 0 },
            ],
          }),
        ],
        names: NAMES,
        rate: null,
        timeZone: 'Europe/Paris',
        now: new Date('2026-11-05T22:30:00Z'),
      }),
    );
    expect(result.hourly).toHaveLength(24);
    expect(result.hourly[20]).toEqual({ hour: 20, revenueMinor: 0, byCreator: [], byKind: [] });
    expect(result.hourly[21]).toEqual({
      hour: 21,
      revenueMinor: 2300,
      byCreator: [
        { creatorId: LINA, revenueMinor: 1800 },
        { creatorId: MAYA, revenueMinor: 500 },
      ],
      byKind: [
        { kind: 'ppv', revenueMinor: 2000 },
        { kind: 'tips', revenueMinor: 300 },
      ],
    });
  });

  it('takes a refund off its sale’s hour, and stops today’s chart at the hour under way (recette L02-01, L02-02)', () => {
    const today = (now: string, day = '2026-11-05') =>
      AgencyInsightsSchema.parse(
        agencyInsights({
          period: 'day',
          span: { ...SPAN, end: '2026-11-05', today: day },
          range: {
            from: '2026-11-05',
            to: '2026-11-05',
            previousFrom: '2026-11-04',
            previousTo: '2026-11-04',
          },
          creators: [
            creator(LINA, 'Lina', [], {
              hours: [
                {
                  isoDay: 4,
                  hour: 9,
                  saleType: 'ppv',
                  currency: 'EUR',
                  grossMinor: 2500,
                  refundedMinor: 2500,
                },
                { isoDay: 4, hour: 10, saleType: 'tip', currency: 'EUR', grossMinor: 3800, refundedMinor: 0 },
              ],
            }),
          ],
          names: NAMES,
          rate: null,
          timeZone: 'Europe/Paris',
          now: new Date(now),
        }),
      );
    // 14 h 37 in Paris: the hours from 0 h to 14 h, none after.
    const result = today('2026-11-05T13:37:00Z');
    expect(result.hourly.map((hour) => hour.hour)).toEqual(Array.from({ length: 15 }, (_, i) => i));
    expect(result.hourly[9]).toEqual({ hour: 9, revenueMinor: 0, byCreator: [], byKind: [] });
    expect(result.hourly.reduce((sum, hour) => sum + hour.revenueMinor, 0)).toBe(3800);
    // The grid of the week says when fans buy: the refunded sale stays on it.
    expect(result.hours[3]?.[9]).toBe(2500);
    // A day gone is drawn whole.
    expect(today('2026-11-06T08:00:00Z', '2026-11-06').hourly).toHaveLength(24);
  });

  it('counts paying fans per creator, the new ones, the ten biggest’s share, never a fan by name', () => {
    const fans = Array.from({ length: 12 }, (_, i) => ({
      key: `account:fan_${String(i)}`,
      currency: 'EUR' as const,
      grossMinor: i === 0 ? 10_000 : 1000,
      previous: false,
      seenBefore: i < 4,
    }));
    const before = Array.from({ length: 7 }, (_, i) => ({
      key: `account:fan_${String(i)}`,
      currency: 'EUR' as const,
      grossMinor: 500,
      previous: true,
      seenBefore: false,
    }));
    const result = insights([
      creator(LINA, 'Lina', [], {
        // Fan 11 was refunded all he spent: he paid nothing.
        fans: [
          ...fans.slice(0, 11),
          {
            key: 'account:fan_11',
            currency: 'EUR' as const,
            grossMinor: 0,
            previous: false,
            seenBefore: false,
          },
          ...before,
        ],
        refundsWithoutSale: 2,
      }),
      // The same key under another creator is another fan.
      creator(MAYA, 'Maya', [], { fans: [...fans.slice(0, 1), ...before.slice(0, 1)] }),
    ]);
    expect(result.fans).toEqual({
      paying: 12,
      previousPaying: 8,
      newPaying: 7,
      // Top ten: 10 000 + 10 000 + 8 × 1000 = 28 000 of 30 000.
      topTenShare: 93,
      averagePerPayingMinor: Math.round(30_000 / 12),
    });
    expect(result.refundsWithoutSale).toBe(2);
    expect(JSON.stringify(result)).not.toContain('fan_');
  });

  it('counts a fan who paid in dollars alone in neither period without a rate', () => {
    const dollars = (previous: boolean) => ({
      key: 'account:fan_usd',
      currency: 'USD' as const,
      grossMinor: 1000,
      previous,
      seenBefore: false,
    });
    const without = insights([creator(LINA, 'Lina', [], { fans: [dollars(false), dollars(true)] })]);
    expect([without.fans.paying, without.fans.previousPaying]).toEqual([0, 0]);
    const withRate = insights([creator(LINA, 'Lina', [], { fans: [dollars(false), dollars(true)] })], {
      day: '2026-11-05',
      rateMicros: 900_000,
    });
    expect([withRate.fans.paying, withRate.fans.previousPaying]).toEqual([1, 1]);
  });

  it('leaves dollars out without a rate and says so, converts them with one', () => {
    const rows = [
      row(),
      row({ currency: 'USD', grossInclVatMinor: 1000, netMinor: 800, agencyMinor: 400, creatorMinor: 400 }),
    ];
    const without = insights([creator(LINA, 'Lina', rows)]);
    expect(without.dollarsLeftOut).toBe(true);
    expect(without.totals.current.revenueMinor).toBe(1200);
    expect(without.totals.current.sales).toBe(1);
    const withRate = insights([creator(LINA, 'Lina', rows)], { day: '2026-11-05', rateMicros: 900_000 });
    expect(withRate.dollarsLeftOut).toBe(false);
    expect(withRate.totals.current.revenueMinor).toBe(1200 + 900);
    expect(withRate.totals.current.sales).toBe(2);
  });

  it('answers an empty agency with zeros and nulls, no made-up figure', () => {
    const result = insights([]);
    expect(result.creators).toEqual([]);
    expect(result.days).toHaveLength(3);
    expect(result.fans.topTenShare).toBeNull();
    expect(result.fans.averagePerPayingMinor).toBeNull();
  });
});

describe('subscribersOf (ADR 0081)', () => {
  const ACCOUNT_B = newId(PlatformAccountIdSchema);
  const READ = new Date('2026-11-06T13:05:00Z');
  function line(day: string, patch: Partial<StatsDay> = {}): StatsDay {
    return {
      platformAccountId: ACCOUNT,
      day,
      newSubscribers: 2,
      unsubscribes: 1,
      activeSubscribers: 100,
      renewals: 3,
      ppvSent: 10,
      ppvPurchased: 4,
      messagesSent: 50,
      messagesReceived: 60,
      readAt: READ,
      ...patch,
    };
  }
  const every = (from: number, to: number, patch: (day: string) => Partial<StatsDay> = () => ({})) =>
    Array.from({ length: to - from + 1 }, (_, i) => {
      const day = `2026-11-0${String(from + i)}`;
      return line(day, patch(day));
    });

  it('is null while the snapshot holds nothing', () => {
    expect(subscribersOf([creator(LINA, 'Lina', [])], RANGE)).toBeNull();
    expect(insights([creator(LINA, 'Lina', [row()])]).subscribers).toBeNull();
  });

  it('sums the period and the one before, with the subscribers before each', () => {
    const stats = every(0 + 1, 6, (day) => ({ activeSubscribers: 100 + Number(day.slice(-1)) }));
    // The day before the previous period (31/10) gives its subscribers before.
    const result = subscribersOf(
      [creator(LINA, 'Lina', [], { stats: [line('2026-10-31', { activeSubscribers: 90 }), ...stats] })],
      RANGE,
    );
    expect(result?.current).toEqual({
      activeAtEnd: 106,
      activeBefore: 103,
      newSubscribers: 6,
      unsubscribes: 3,
      renewals: 9,
      ppvSent: 30,
      ppvPurchased: 12,
      messagesSent: 150,
      messagesReceived: 180,
      daysRead: 3,
      days: 3,
    });
    expect(result?.previous.activeBefore).toBe(90);
    expect(result?.previous.activeAtEnd).toBe(103);
    expect(result?.days).toEqual([
      { day: '2026-11-04', active: 104 },
      { day: '2026-11-05', active: 105 },
      { day: '2026-11-06', active: 106 },
    ]);
    expect(result?.readAt).toBe(READ.toISOString());
  });

  it('never counts a day one account has not been read for, and says how many days it counted', () => {
    const result = subscribersOf(
      [
        creator(LINA, 'Lina', [], { stats: every(4, 6) }),
        // Maya's account has today, not yesterday.
        creator(MAYA, 'Maya', [], {
          stats: [
            line('2026-11-04', { platformAccountId: ACCOUNT_B }),
            line('2026-11-06', { platformAccountId: ACCOUNT_B }),
          ],
        }),
      ],
      RANGE,
    );
    expect(result?.days.map((one) => one.active)).toEqual([200, null, 200]);
    expect(result?.current.daysRead).toBe(2);
    expect(result?.current.newSubscribers).toBe(8);
    expect(result?.current.activeAtEnd).toBe(200);
    // Nothing before the period: its subscribers before are unknown, never zero.
    expect(result?.current.activeBefore).toBeNull();
    expect(result?.previous.daysRead).toBe(0);
  });

  it('leaves a count still computed by the platform null for the whole period', () => {
    const result = subscribersOf(
      [
        creator(LINA, 'Lina', [], {
          stats: every(4, 6, (day) => (day === '2026-11-06' ? { messagesSent: null, ppvSent: null } : {})),
        }),
      ],
      RANGE,
    );
    expect(result?.current.messagesSent).toBeNull();
    expect(result?.current.ppvSent).toBeNull();
    expect(result?.current.messagesReceived).toBe(180);
    expect(result?.current.ppvPurchased).toBe(12);
  });

  it('passes the contract', () => {
    const result = insights([creator(LINA, 'Lina', [row()], { stats: every(4, 6) })]);
    expect(AgencyInsightsSchema.parse(result).subscribers?.current.daysRead).toBe(3);
  });
});

describe('the refunds one by one (ADR 0092 § 4)', () => {
  const refund = (patch: Partial<AgencyCreatorRead['refunds'][number]> = {}) => ({
    saleType: 'ppv' as const,
    currency: 'EUR' as const,
    grossInclVatMinor: 1200,
    refundedAt: new Date('2026-11-06T10:00:00Z'),
    saleOccurredAt: new Date('2026-11-04T09:00:00Z'),
    seller: theo,
    ...patch,
  });

  it('lists every creator’s refunds, the latest first, the seller named and the whole days since the sale', () => {
    const read = insights([
      creator(LINA, 'Lina Test', [], {
        refunds: [
          refund(),
          refund({ saleType: 'subscription', refundedAt: new Date('2026-11-04T09:30:00Z') }),
        ],
      }),
      creator(MAYA, 'Maya Démo', [], {
        refunds: [
          refund({
            seller: { kind: 'agent' },
            refundedAt: new Date('2026-11-05T12:00:00Z'),
            saleOccurredAt: null,
          }),
        ],
      }),
    ]);
    expect(read.refundList).toEqual([
      {
        refundedAt: '2026-11-06T10:00:00.000Z',
        creatorId: LINA,
        kind: 'ppv',
        amountMinor: 1200,
        seller: { kind: 'member', memberId: THEO, name: 'Théo' },
        delayDays: 2,
      },
      {
        refundedAt: '2026-11-05T12:00:00.000Z',
        creatorId: MAYA,
        kind: 'ppv',
        amountMinor: 1200,
        seller: { kind: 'agent' },
        delayDays: null,
      },
      expect.objectContaining({ creatorId: LINA, kind: 'subscriptions', delayDays: 0 }),
    ]);
  });

  it('converts a dollar refund at the rate, and says none without one', () => {
    const lines = [
      creator(LINA, 'Lina Test', [], { refunds: [refund({ currency: 'USD', grossInclVatMinor: 1000 })] }),
    ];
    expect(insights(lines).refundList[0]?.amountMinor).toBeNull();
    expect(insights(lines, { day: '2026-11-01', rateMicros: 900_000 }).refundList[0]?.amountMinor).toBe(900);
  });
});

describe('the refunds that arrived in the period (ADR 0092, 22/12/2026)', () => {
  const arrived = (patch: Partial<AgencyCreatorRead['refundsArrived'][number]> = {}) => ({
    saleType: 'ppv' as const,
    currency: 'EUR' as const,
    grossInclVatMinor: 1200,
    agencyMinor: 300,
    creatorMinor: 500,
    refundedAt: new Date('2026-11-06T10:00:00Z'),
    saleDay: '2026-10-02',
    seller: theo,
    ...patch,
  });

  it('gives every creator’s, the latest first, with the parts taken back and the sale’s day', () => {
    const read = insights([
      creator(LINA, 'Lina Test', [], { refundsArrived: [arrived()] }),
      creator(MAYA, 'Maya Démo', [], {
        refundsArrived: [arrived({ refundedAt: new Date('2026-11-06T12:00:00Z'), saleDay: null })],
      }),
    ]);
    expect(read.refundsArrived).toEqual([
      expect.objectContaining({ creatorId: MAYA, saleDay: null }),
      {
        refundedAt: '2026-11-06T10:00:00.000Z',
        creatorId: LINA,
        kind: 'ppv',
        amountMinor: 1200,
        agencyMinor: 300,
        creatorMinor: 500,
        seller: { kind: 'member', memberId: THEO, name: 'Théo' },
        saleDay: '2026-10-02',
      },
    ]);
    // In no figure of the period, nor in the list of what its totals take off.
    expect(read.totals.current.refunds).toBe(0);
    expect(read.refundList).toEqual([]);
  });

  it('converts a dollar refund and its parts at the rate, and says none without one', () => {
    const lines = [creator(LINA, 'Lina Test', [], { refundsArrived: [arrived({ currency: 'USD' })] })];
    const amounts = (read: ReturnType<typeof insights>) =>
      read.refundsArrived.map((one) => [one.amountMinor, one.agencyMinor, one.creatorMinor]);
    expect(amounts(insights(lines))).toEqual([[null, null, null]]);
    expect(amounts(insights(lines, { day: '2026-11-01', rateMicros: 900_000 }))).toEqual([[1080, 270, 450]]);
  });
});

describe('the month’s revenue objectives (ADR 0092 § 6)', () => {
  const NOV = { from: '2026-11-01', to: '2026-11-10' };

  it('carries each revenue to the month’s end at its pace, sums the objectives set, and leaves out a creator without one (L01-51)', () => {
    const read = objectivesOf(
      NOV,
      [
        { creatorId: LINA, objectiveMinor: 300_000 },
        { creatorId: MAYA, objectiveMinor: null },
      ],
      new Map([
        [LINA, 100_000],
        [MAYA, 20_000],
      ]),
    );
    expect(read).toEqual({
      month: '2026-11-01',
      daysGone: 10,
      days: 30,
      creators: [
        { creatorId: LINA, objectiveMinor: 300_000, revenueMinor: 100_000, projectedMinor: 300_000 },
        { creatorId: MAYA, objectiveMinor: null, revenueMinor: 20_000, projectedMinor: 60_000 },
      ],
      objectiveMinor: 300_000,
      // Maya has no objective: her sales stay out of the agency's gauge.
      revenueMinor: 100_000,
      projectedMinor: 300_000,
    });
  });

  it('projects nothing once the month is over, and says no objective when none is set', () => {
    const read = objectivesOf(
      { from: '2026-10-01', to: '2026-10-31' },
      [{ creatorId: LINA, objectiveMinor: null }],
      new Map(),
    );
    expect(read).toMatchObject({
      daysGone: 31,
      days: 31,
      objectiveMinor: null,
      revenueMinor: 0,
      projectedMinor: null,
    });
    expect(read.creators[0]?.projectedMinor).toBeNull();
  });

  it('reads them on a calendar month only', () => {
    const lines = [creator(LINA, 'Lina Test', [row()], { objectiveMinor: 50_000 })];
    expect(insights(lines).objectives).toBeNull();
    const month = AgencyInsightsSchema.parse(
      agencyInsights({
        period: null,
        span: { unit: 'month', partial: true, end: '2026-11-30', compare: 'previous', today: '2026-11-06' },
        range: { from: '2026-11-01', to: '2026-11-06', previousFrom: '2026-10-01', previousTo: '2026-10-06' },
        creators: lines,
        names: NAMES,
        rate: null,
        timeZone: 'Europe/Paris',
        now: new Date('2026-11-06T12:00:00Z'),
      }),
    );
    expect(month.objectives).toMatchObject({
      objectiveMinor: 50_000,
      revenueMinor: 1200,
      daysGone: 6,
      days: 30,
    });
  });
});
