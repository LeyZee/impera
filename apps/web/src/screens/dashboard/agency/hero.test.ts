import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import { goalWord, todayWord } from './hero';

/* Invented figures (fixture, CLAUDE.md § 8 bis). */
const week = AGENCY_WEEK;

describe('the hero of the Dashboard (« Le canal », 22/12)', () => {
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
