import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import { heroSpan, passedWord, todayWord, versusOf } from './hero';
import type { Pace } from './owner';

/* Invented figures (fixture, CLAUDE.md § 8 bis). */
const week = AGENCY_WEEK;

describe('the hero of the Dashboard (« Le canal », 22/12)', () => {
  const pace = (revenueMinor: number): Pace => ({
    goalMinor: 100_000,
    revenueMinor,
    fill: 100,
    mark: 50,
    projectedMinor: null,
    tone: 'up',
    word: 'Dans les clous',
  });
  const steps = [60_000, 120_000].map((total, i) => ({
    key: `2026-11-0${String(i + 1)}`,
    title: '',
    total,
  }));

  it('draws the whole period: its steps to come, its objective while it is ahead, its two ends', () => {
    const running = {
      from: '2026-11-01',
      to: '2026-11-06',
      span: { ...week.span, unit: 'month' as const, partial: true, end: '2026-11-30' },
    };
    expect(heroSpan(running, { steps, axis: ['1er nov.', '6 nov.'] }, pace(50_000))).toEqual({
      slots: 30,
      goal: 100_000,
      goalWord: 'Objectif 1\u00a0000\u00a0€',
      axis: ['1er nov.', '30 nov.'],
    });
    // Once passed, its ring is no longer hung ahead: the day it was passed is said instead.
    expect(heroSpan(running, { steps, axis: [] }, pace(120_000)).goalWord).toBeNull();
    expect(heroSpan({ ...running, from: running.to }, { steps, axis: [] }, null)).toMatchObject({
      slots: 24,
      axis: ['minuit', '24 h'],
    });
  });

  it('says the day the objective was passed, nothing before', () => {
    expect(passedWord({ steps }, pace(120_000))).toBe('Objectif passé le 2 nov.');
    expect(passedWord({ steps: steps.slice(0, 1) }, pace(60_000))).toBeNull();
    expect(passedWord({ steps }, null)).toBeNull();
  });

  it('compares in one share, or says why it cannot', () => {
    expect(versusOf(week)).toMatchObject({ change: '+18\u00a0%', up: true });
    expect(versusOf({ ...week, registerSince: '2026-11-01' })).toEqual({
      change: null,
      up: false,
      text: 'Lu depuis le 1er nov., pas de comparaison',
    });
    const { current, previous } = week.totals;
    expect(versusOf({ ...week, totals: { current, previous: { ...previous, revenueMinor: 0 } } })).toBeNull();
  });

  it('says today only while the period read holds it', () => {
    const today = { today: 3_800, yesterday: 8_900 };
    expect(todayWord(week, today)).toEqual({ today: '38\u00a0€', yesterday: '89\u00a0€' });
    expect(todayWord({ ...week, from: '2026-10-01', to: '2026-10-31' }, today)).toBeNull();
    expect(todayWord({ ...week, from: week.to }, today)).toBeNull();
    expect(todayWord(week, null)).toBeNull();
  });
});
