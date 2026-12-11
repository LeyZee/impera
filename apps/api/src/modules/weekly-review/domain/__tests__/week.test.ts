import { describe, expect, it } from 'vitest';

import { midnightIn, reviewWeek, wallOf, weekToReview } from '../week';

const PARIS = 'Europe/Paris';

describe('the weeks of the review (ADR 0194 § 1)', () => {
  it('starts a day at its midnight in the agency’s zone, in winter and in summer', () => {
    expect(midnightIn('2026-11-09', PARIS).toISOString()).toBe('2026-11-08T23:00:00.000Z');
    expect(midnightIn('2026-07-06', PARIS).toISOString()).toBe('2026-07-05T22:00:00.000Z');
    // The week of the change of time is an hour longer.
    const week = reviewWeek('2026-10-19', PARIS);
    expect((week.to.getTime() - week.from.getTime()) / 3_600_000).toBe(7 * 24 + 1);
    expect(week.next.from).toEqual(week.to);
  });

  it('reads the wall clock of an instant', () => {
    expect(wallOf(new Date('2026-11-15T23:30:00Z'), PARIS)).toEqual({
      day: '2026-11-16',
      hour: 0,
      isoDay: 1,
    });
  });

  it('reviews the week just over once Monday’s hour has come, and catches up a missed Monday', () => {
    // Monday 16/11, 6:30 and 7:30 in Paris, the hour set at 7 (an invented one).
    expect(weekToReview(new Date('2026-11-16T05:30:00Z'), PARIS, 7)).toBeNull();
    expect(weekToReview(new Date('2026-11-16T06:30:00Z'), PARIS, 7)).toBe('2026-11-09');
    expect(weekToReview(new Date('2026-11-18T10:00:00Z'), PARIS, 7)).toBe('2026-11-09');
    expect(weekToReview(new Date('2026-11-22T22:00:00Z'), PARIS, 7)).toBe('2026-11-09');
  });
});
