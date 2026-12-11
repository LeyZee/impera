import { describe, expect, it } from 'vitest';

import { monthsOfWeek, weekObjective } from '../week-objective';

// Invented objectives (ADR 0010): the real ones are the owner's.
describe('weekObjective (ADR 0194 § 2, item 1)', () => {
  it('takes each day’s share of its month', () => {
    expect(monthsOfWeek('2026-11-09')).toEqual(['2026-11-01']);
    expect(weekObjective('2026-11-09', new Map([['2026-11-01', 91_230]]))).toEqual({
      objectiveMinor: Math.round((91_230 / 30) * 7),
    });
  });

  it('splits a week across two months', () => {
    expect(monthsOfWeek('2026-11-30')).toEqual(['2026-11-01', '2026-12-01']);
    const objective = weekObjective(
      '2026-11-30',
      new Map([
        ['2026-11-01', 60_300],
        ['2026-12-01', 93_310],
      ]),
    );
    expect(objective).toEqual({ objectiveMinor: Math.round(60_300 / 30 + (93_310 / 31) * 6) });
  });

  it('has none when a month it touches has none set', () => {
    expect(weekObjective('2026-11-30', new Map([['2026-11-01', 60_300]]))).toEqual({ objectiveMinor: null });
  });
});
