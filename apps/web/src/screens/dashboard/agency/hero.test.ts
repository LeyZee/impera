import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import { comparedWord, gapOf, goalWord, periodWord, todayWord } from './hero';

/* Invented figures (fixture, CLAUDE.md § 8 bis). */
const week = AGENCY_WEEK;
const month = {
  ...week,
  span: { ...week.span, unit: 'month' as const, partial: true },
  from: '2026-11-01',
  to: '2026-11-06',
  previousFrom: '2026-10-01',
  previousTo: '2026-10-06',
};
const totals = (now: number, before: number): typeof week.totals => ({
  current: { ...week.totals.current, revenueMinor: now },
  previous: { ...week.totals.previous, revenueMinor: before },
});

describe('the hero of the Dashboard (« Le canal », 22/12)', () => {
  it('names the period and the days compared inside a sentence, the year only when it is another', () => {
    expect(periodWord(month)).toBe('novembre');
    expect(comparedWord(month)).toBe('octobre');
    expect(periodWord({ ...month, from: '2025-11-01', to: '2025-11-30' })).toBe('novembre 2025');
    expect(comparedWord(week)).toBe('24–30 oct.');
  });

  it('says the change in euros against the days compared, never a bare percentage', () => {
    expect(gapOf({ ...month, totals: totals(120_000, 100_000) })).toEqual({
      amount: '200\u00a0€ de plus',
      against: 'qu’octobre au même jour',
    });
    expect(gapOf({ ...week, totals: totals(90_000, 100_000) })).toEqual({
      amount: '100\u00a0€ de moins',
      against: 'que les 24–30 oct.',
    });
    expect(gapOf({ ...week, totals: totals(1, 1) })?.amount).toBe('Autant');
  });

  it('compares nothing when the register does not reach back to those days', () => {
    expect(gapOf({ ...week, registerSince: '2026-10-28' })).toBeNull();
  });

  it('gives the real share of the objective, past 100 once it is passed', () => {
    const pace = {
      goalMinor: 100_000,
      revenueMinor: 120_000,
      fill: 100,
      mark: 50,
      projectedMinor: null,
      tone: 'up' as const,
      word: 'Objectif atteint',
    };
    expect(goalWord(pace)).toBe('120\u00a0% de l’objectif');
  });

  it('says today only while the period read holds it', () => {
    const today = { today: 3_800, yesterday: 8_900 };
    expect(todayWord(week, today)).toEqual({ today: '38\u00a0€', yesterday: '89\u00a0€' });
    expect(todayWord({ ...week, from: '2026-10-01', to: '2026-10-31' }, today)).toBeNull();
    expect(todayWord({ ...week, from: week.to }, today)).toBeNull();
    expect(todayWord(week, null)).toBeNull();
  });
});
