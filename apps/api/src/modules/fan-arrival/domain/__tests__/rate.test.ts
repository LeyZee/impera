import { describe, expect, it } from 'vitest';

import { arrivalRate, lastCompleteDay, type Arrival } from '../rate';

const at = (iso: string) => new Date(iso);
const arrived = (day: string, more: Partial<Arrival> = {}): Arrival => ({
  day,
  arrivedAt: at(`${day}T12:00:00Z`),
  wroteAt: null,
  touchedAt: null,
  answeredAt: null,
  welcomesBefore: 0,
  ...more,
});

describe('the share of new subscribers who write', () => {
  const days = { from: '2026-03-02', to: '2026-03-03' };

  it('counts who wrote in time, who only tapped an opener and who said nothing', () => {
    const rate = arrivalRate(
      days,
      [
        arrived('2026-03-02', { wroteAt: at('2026-03-04T12:00:00Z'), welcomesBefore: 1 }),
        arrived('2026-03-02', { wroteAt: at('2026-03-04T12:00:01Z'), welcomesBefore: 2 }),
        arrived('2026-03-02', { wroteAt: at('2026-03-02T12:00:00Z') }),
        arrived('2026-03-03', { wroteAt: at('2026-03-03T18:00:00Z'), welcomesBefore: 2 }),
        arrived('2026-03-03', {
          touchedAt: at('2026-03-03T12:00:00Z'),
          answeredAt: at('2026-03-03T13:00:00Z'),
        }),
        arrived('2026-03-03', {
          touchedAt: at('2026-03-03T12:00:00Z'),
          answeredAt: at('2026-03-09T13:00:00Z'),
        }),
        arrived('2026-03-04', { wroteAt: at('2026-03-04T13:00:00Z') }),
      ],
      new Map(),
    );
    expect(rate).toEqual({
      ...days,
      arrived: 6,
      official: false,
      wrote: 3,
      touched: 2,
      touchedAnswered: 1,
      silent: 1,
      wroteAfter: { openers: 1, welcome_1: 1, welcome_2: 1, welcome_3: 0 },
    });
  });

  it('takes the platform’s own count as the base: who Impera never saw said nothing', () => {
    const seen = [arrived('2026-03-02', { wroteAt: at('2026-03-02T13:00:00Z') })];
    const told = new Map([
      ['2026-03-01', 50],
      ['2026-03-02', 3],
      ['2026-03-03', 1],
    ]);
    expect(arrivalRate(days, seen, told)).toMatchObject({ arrived: 4, official: true, wrote: 1, silent: 3 });
  });

  it('leaves the platform’s count when a day is missing or when it is below the fans seen', () => {
    const seen = [arrived('2026-03-02'), arrived('2026-03-03')];
    expect(arrivalRate(days, seen, new Map([['2026-03-02', 9]]))).toMatchObject({
      arrived: 2,
      official: false,
    });
    const low = new Map([
      ['2026-03-02', 1],
      ['2026-03-03', 0],
    ]);
    expect(arrivalRate(days, seen, low)).toMatchObject({ arrived: 2, official: false, silent: 2 });
  });

  it('stops at the last day whose every subscriber had his full delay, in her zone', () => {
    // 00:30 in Paris on the 10th: the 8th at 00:30 is 48 hours ago, so the 7th is the last whole day.
    expect(lastCompleteDay(at('2026-03-09T23:30:00Z'), 'Europe/Paris')).toBe('2026-03-07');
    expect(lastCompleteDay(at('2026-03-09T22:30:00Z'), 'Europe/Paris')).toBe('2026-03-06');
  });
});
