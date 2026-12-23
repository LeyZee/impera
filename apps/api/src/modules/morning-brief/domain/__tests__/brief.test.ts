import { CreatorIdSchema, type AgencyInsights, type LyahRange } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { morningBrief, type MorningFacts } from '../brief';
import { dayStart, hourAt, monthEnd, shiftDay } from '../clock';
import { isReady, isRinging, MORNING_BRIEF_OFF } from '../settings';

/** An invented agency (ADR 0010): Lina sells every day, Maya too until yesterday. Every figure is made up. */
const LINA = CreatorIdSchema.parse('00000000-0000-4000-8000-00000000a001');
const MAYA = CreatorIdSchema.parse('00000000-0000-4000-8000-00000000a002');
/** A Monday; yesterday is Sunday 20 December. */
const TODAY = '2026-12-21';

type Day = AgencyInsights['days'][number];
const day = (at: string, lina: number, maya: number): Day => ({
  day: at,
  revenueMinor: lina + maya,
  agencyMinor: 0,
  creatorMinor: 0,
  byCreator: [
    ...(lina === 0 ? [] : [{ creatorId: LINA, revenueMinor: lina }]),
    ...(maya === 0 ? [] : [{ creatorId: MAYA, revenueMinor: maya }]),
  ],
  byKind: [],
});

/** From 22 November to today: 40 € each a day; yesterday 90 € for Lina alone, today 38 €. */
const DAYS = Array.from({ length: 30 }, (_, i) => shiftDay('2026-11-22', i)).map((at) =>
  at === TODAY ? day(at, 3_800, 0) : at === '2026-12-20' ? day(at, 9_000, 0) : day(at, 4_000, 4_000),
);

const figures = (revenueMinor: number, sales: number) => ({
  revenueMinor,
  revenueExclVatMinor: 0,
  netMinor: 0,
  agencyMinor: 0,
  creatorMinor: 0,
  agencyTransferVatMinor: 0,
  sales,
  refunds: 0,
});
const agent = (
  creatorId: typeof LINA,
  conversations: number,
  sales: number,
): LyahRange['creators'][number] => ({
  creatorId,
  ai: { conversations, sales, salesEurMinor: 0 },
  human: { conversations: 0, sales: 0, salesEurMinor: 0 },
  aiCostEurMinor: 0,
});

const facts = (patch: Partial<MorningFacts> = {}): MorningFacts => ({
  today: TODAY,
  timeZone: 'Europe/Paris',
  feeds: [{ state: 'connected', lastReadAt: '2026-12-21T07:50:00.000Z' }],
  recent: {
    creators: [
      { creatorId: LINA, name: 'Lina Test' },
      { creatorId: MAYA, name: 'Maya Démo' },
    ],
    days: DAYS,
    registerSince: '2026-10-01',
  },
  yesterday: {
    totals: { current: figures(9_000, 6), previous: figures(0, 0) },
    byCreator: [
      { creatorId: LINA, previousRevenueMinor: 0, ...figures(9_000, 6) },
      { creatorId: MAYA, previousRevenueMinor: 0, ...figures(0, 0) },
    ],
  },
  month: { days: DAYS.filter((one) => one.day >= '2026-12-01'), objectives: null },
  agentYesterday: { creators: [agent(LINA, 9, 1), agent(MAYA, 0, 0)] },
  agentSince: { creators: [agent(LINA, 14, 2), agent(MAYA, 0, 0)] },
  ...patch,
});

const objectives = (lina: number | null, maya: number | null): MorningFacts['month']['objectives'] => ({
  month: '2026-12-01',
  daysGone: 21,
  days: 31,
  creators: [
    { creatorId: LINA, objectiveMinor: lina, revenueMinor: 0, projectedMinor: null },
    { creatorId: MAYA, objectiveMinor: maya, revenueMinor: 0, projectedMinor: null },
  ],
  objectiveMinor: lina === null && maya === null ? null : (lina ?? 0) + (maya ?? 0),
  revenueMinor: 0,
  projectedMinor: null,
});

describe('the brief of yesterday (ADR 0202)', () => {
  it('puts first a creator without a sale who usually sells, with her eight days', () => {
    const brief = morningBrief(facts(), 5);
    expect(brief.day).toBe('2026-12-20');
    expect(brief.totalMinor).toBe(9_000);
    expect(brief.creators.map((one) => [one.name, one.silent, one.sales, one.agentSales])).toEqual([
      ['Maya Démo', true, 0, 0],
      ['Lina Test', false, 6, 1],
    ]);
    expect(brief.creators[0]?.days.map((one) => one.revenueMinor)).toEqual([
      4_000, 4_000, 4_000, 4_000, 4_000, 4_000, 4_000, 0,
    ]);
    expect(brief.creators[0]?.days.at(-1)?.day).toBe('2026-12-20');
  });

  it('flags nobody without his setting, nor one who sells less often than it asks', () => {
    expect(morningBrief(facts(), null).creators.some((one) => one.silent)).toBe(false);
    const rare = facts().recent.days.map((one) =>
      one.day > '2026-12-15' && one.day < TODAY ? { ...one, byCreator: one.byCreator.slice(0, 1) } : one,
    );
    const recent = { ...facts().recent, days: rare };
    // Three of the seven days before: 13, 14 and 15 December.
    expect(morningBrief(facts({ recent }), 3).creators[0]?.silent).toBe(true);
    expect(morningBrief(facts({ recent }), 4).creators.some((one) => one.silent)).toBe(false);
  });

  it('compares a Sunday with the last four Sundays the register holds', () => {
    expect(morningBrief(facts(), null).usual).toEqual({ averageMinor: 8_000, weeks: 4 });
    const since = (registerSince: string | null) =>
      morningBrief(facts({ recent: { ...facts().recent, registerSince } }), null).usual;
    expect(since('2026-12-01')).toEqual({ averageMinor: 8_000, weeks: 2 });
    expect(since('2026-12-13')).toEqual({ averageMinor: 8_000, weeks: 1 });
    expect(since('2026-12-14')).toBeNull();
    expect(since(null)).toBeNull();
  });

  it('says what each day left must bring, today counted and its sales left out, to the euro above', () => {
    const month = (goal: MorningFacts['month']['objectives'], days = facts().month.days) =>
      morningBrief(facts({ month: { days, objectives: goal } }), null).pace;
    // Lina: 19 days at 40 € and one at 90 €, 850 €; 1 000 € asked, 150 € over 11 days.
    expect(month(objectives(100_000, null))).toEqual({ month: '2026-12-01', perDayMinor: 1_400 });
    expect(month(objectives(100_000, 76_000))).toEqual({ month: '2026-12-01', perDayMinor: 1_400 });
    expect(month(objectives(80_000, null))?.perDayMinor).toBe(0);
    expect(month(objectives(null, null))).toBeNull();
    expect(month(null)).toBeNull();
  });

  it('starts the new month’s objective from nothing on its first day', () => {
    const today = '2026-12-01';
    const goal = objectives(31_000, null);
    const brief = morningBrief(
      facts({
        today,
        feeds: [{ state: 'connected', lastReadAt: '2026-12-01T07:50:00.000Z' }],
        month: { days: [day(today, 5_000, 0)], objectives: goal },
      }),
      null,
    );
    expect(brief.pace?.perDayMinor).toBe(1_000);
  });

  it('judges nothing while yesterday is not read to its end', () => {
    const late = morningBrief(
      facts({
        // 23:40 in Paris, the evening before.
        feeds: [{ state: 'connected', lastReadAt: '2026-12-20T22:40:00.000Z' }],
        month: { days: facts().month.days, objectives: objectives(100_000, null) },
      }),
      1,
    );
    expect(late.reading).toEqual({
      complete: false,
      stopped: false,
      lastReadAt: '2026-12-20T22:40:00.000Z',
    });
    expect([late.usual, late.pace, late.since]).toEqual([null, null, null]);
    expect(late.creators.some((one) => one.silent)).toBe(false);
    // Half past midnight in Paris is still the 20th in UTC: the sales' zone decides.
    const read = facts({ feeds: [{ state: 'connected', lastReadAt: '2026-12-20T23:30:00.000Z' }] });
    expect(morningBrief(read, 1).reading.complete).toBe(true);
  });

  it('follows the register read the longest ago, and says when one stopped', () => {
    const brief = morningBrief(
      facts({
        feeds: [
          { state: 'connected', lastReadAt: '2026-12-21T07:50:00.000Z' },
          { state: 'needs_reconnect', lastReadAt: '2026-12-20T20:40:00.000Z' },
        ],
      }),
      1,
    );
    expect(brief.reading).toEqual({ complete: false, stopped: true, lastReadAt: '2026-12-20T20:40:00.000Z' });
    const never = facts({ feeds: [{ state: 'connected', lastReadAt: null }] });
    expect(morningBrief(never, 1).reading).toEqual({ complete: false, stopped: false, lastReadAt: null });
  });

  it('tells what happened since midnight, and nothing when nothing did', () => {
    expect(morningBrief(facts(), null).since).toEqual({
      revenueMinor: 3_800,
      agent: { conversations: 14, sales: 2, creatorIds: [LINA] },
    });
    const calm = facts({
      recent: { ...facts().recent, days: DAYS.filter((one) => one.day !== TODAY) },
      agentSince: { creators: [agent(LINA, 0, 0)] },
    });
    expect(morningBrief(calm, null).since).toBeNull();
  });
});

describe('when the brief waits and when it rings', () => {
  const on = { settings: { enabled: true, hour: 9, silentFromDays: null }, seenDay: null };

  it('waits from his hour until « C’est vu », and never while off', () => {
    expect(isReady({ settings: MORNING_BRIEF_OFF, seenDay: null }, TODAY, 12)).toBe(false);
    expect([8, 9, 23].map((hour) => isReady(on, TODAY, hour))).toEqual([false, true, true]);
    expect(isReady({ ...on, seenDay: '2026-12-20' }, TODAY, 12)).toBe(false);
    expect(isReady({ ...on, seenDay: '2026-12-19' }, TODAY, 12)).toBe(true);
  });

  it('rings in the hours after his, never in the evening because he just turned it on', () => {
    expect([8, 9, 11, 12, 20].map((hour) => isRinging(on, TODAY, hour))).toEqual([
      false,
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('the days of the sales’ zone', () => {
  it('finds midnight, summer and winter, and around the change of time', () => {
    expect(dayStart('2026-12-21', 'Europe/Paris').toISOString()).toBe('2026-12-20T23:00:00.000Z');
    expect(dayStart('2026-07-01', 'Europe/Paris').toISOString()).toBe('2026-06-30T22:00:00.000Z');
    expect(dayStart('2026-10-25', 'Europe/Paris').toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(dayStart('2026-10-26', 'Europe/Paris').toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });

  it('reads the hour and the month’s last day', () => {
    expect(hourAt(new Date('2026-12-20T23:30:00Z'), 'Europe/Paris')).toBe(0);
    expect([monthEnd('2026-12-21'), monthEnd('2028-02-03')]).toEqual(['2026-12-31', '2028-02-29']);
  });
});
