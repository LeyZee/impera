import type { AgencyInsights } from '@impera/contracts';

import { firstDrawn } from './AgencyInsights';
import { cumulative } from './owner';
import { comparable } from './period';
import { dayLabel, hoursLabel, shortDay } from './view';

/*
 * The running totals behind « Le canal » (quay-money.ts): the period's steps, and the days compared beside them. Pure.
 */

export interface Point {
  readonly key: string;
  readonly title: string;
  readonly brief: string;
  /** The day's (or the hour's) revenue. */
  readonly cents: number;
  /** The running total at its end. */
  readonly total: number;
}

/** The period's points from the register's first day, one per day, or one per hour when the period is one day. */
export function pointsOf(insights: AgencyInsights): Point[] {
  const oneDay = insights.from === insights.to;
  const raw = oneDay
    ? insights.hourly.map((hour) => ({
        key: String(hour.hour),
        title: hoursLabel(hour.hour),
        brief: hoursLabel(hour.hour),
        cents: hour.revenueMinor,
      }))
    : insights.days.slice(firstDrawn(insights)).map((day) => ({
        key: day.day,
        title: dayLabel(day.day),
        brief: shortDay(day.day),
        cents: day.revenueMinor,
      }));
  const totals = cumulative(raw.map((one) => one.cents));
  return raw.map((one, i) => ({ ...one, total: totals[i] ?? 0 }));
}

/** The period compared, day for day, as a running total; nothing when the register does not reach back to it. */
export function comparedTotals(insights: AgencyInsights, length: number): number[] | null {
  if (insights.from === insights.to || !comparable(insights)) return null;
  const first = firstDrawn(insights);
  const before = insights.previousDays.slice(first, first + length).map((one) => one.revenueMinor);
  return before.length < 2 ? null : cumulative(before);
}
