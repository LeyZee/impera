import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import { againstWords, periodWord, quayMoney, spanWord, todayOf } from './quay-money';

/* The fixture's invented week, 31/10 to 06/11, read on its last day. */
const now = new Date('2026-11-06T14:00:00.000Z');
const month = {
  ...AGENCY_WEEK,
  span: { ...AGENCY_WEEK.span, unit: 'month' as const, partial: true, today: '2026-11-06' },
  from: '2026-11-01',
  previousFrom: '2026-10-01',
  previousTo: '2026-10-06',
};

describe('the money of a period over the water', () => {
  it('adds the days up, beside those of the period before, day for day', () => {
    const read = quayMoney(AGENCY_WEEK, now);
    const revenue = AGENCY_WEEK.days.map((day) => day.revenueMinor);
    expect(read.steps).toHaveLength(revenue.length);
    expect(read.steps[0]?.total).toBe(revenue[0]);
    expect(read.steps.at(-1)?.total).toBe(revenue.reduce((sum, one) => sum + one, 0));
    expect(read.before).toHaveLength(revenue.length);
    expect(read.axis).toHaveLength(2);
  });

  it('stops a day under way at the hour it is, in the register’s zone', () => {
    const day = {
      ...AGENCY_WEEK,
      span: { ...AGENCY_WEEK.span, unit: 'day' as const },
      from: '2026-11-06',
      to: '2026-11-06',
      hourly: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        revenueMinor: 100,
        byCreator: [],
        byKind: [],
      })),
    };
    // 14 h UTC is 15 h in Paris: sixteen hours begun.
    expect(quayMoney(day, now).steps).toHaveLength(16);
    // A day gone keeps its twenty-four.
    expect(quayMoney({ ...day, span: { ...day.span, today: '2026-11-07' } }, now).steps).toHaveLength(24);
  });

  it('says the gap in words, to the euro, against the same days of the month before', () => {
    const { current, previous } = AGENCY_WEEK.totals;
    const gap = Math.round((current.revenueMinor - previous.revenueMinor) / 100);
    expect(againstWords(month)).toBe(`${String(gap)}\u00a0€ de plus qu’octobre au même jour`);
    expect(againstWords({ ...month, totals: { current: previous, previous: current } })).toBe(
      `${String(gap)}\u00a0€ de moins qu’octobre au même jour`,
    );
    expect(againstWords({ ...month, totals: { current, previous: current } })).toBe(
      'autant qu’octobre au même jour',
    );
  });

  it('says since when the register is read when it does not reach back; nothing when it holds nothing there', () => {
    expect(againstWords({ ...month, registerSince: '2026-11-01' })).toBe(
      'Lu depuis le 1er nov., pas de comparaison',
    );
    expect(
      againstWords({
        ...month,
        totals: { ...month.totals, previous: { ...month.totals.previous, revenueMinor: 0 } },
      }),
    ).toBeNull();
  });

  it('says today’s sales apart, only when the period is more than today and reaches it', () => {
    expect(todayOf(AGENCY_WEEK)).toBe(AGENCY_WEEK.days.at(-1)?.revenueMinor);
    expect(todayOf({ ...AGENCY_WEEK, from: AGENCY_WEEK.to })).toBeNull();
    expect(todayOf({ ...AGENCY_WEEK, span: { ...AGENCY_WEEK.span, today: '2026-11-09' } })).toBeNull();
  });

  it('names the period in a sentence and on its button', () => {
    expect([spanWord(AGENCY_WEEK), periodWord(AGENCY_WEEK)]).toEqual(['cette semaine', 'Cette semaine']);
    expect([spanWord(month), periodWord(month)]).toEqual(['ce mois', 'Novembre']);
    const gone = { ...month, span: { ...month.span, today: '2026-12-03' } };
    expect(spanWord(gone)).toBe('en novembre');
  });
});
