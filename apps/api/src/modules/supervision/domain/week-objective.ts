import type { WeekObjective } from '@impera/contracts';

import { shiftDay } from './agency-insights';

const daysIn = (monthFrom: string): number => {
  const start = Date.parse(`${monthFrom}T00:00:00Z`);
  const next = new Date(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return Math.round((next.getTime() - start) / 86_400_000);
};

/**
 * The objective of the week from Monday `monday` (ADR 0194 § 2, item 1): each of its seven days takes its month's
 * share of that month's objective (the sum of those the owner set, ADR 0092 § 6). A month the week touches with no
 * objective set leaves the week without one: a setting absent turns off what depends on it. Pure.
 */
export function weekObjective(
  monday: string,
  objectiveOfMonth: ReadonlyMap<string, number | null>,
): WeekObjective {
  let total = 0;
  for (let offset = 0; offset < 7; offset += 1) {
    const monthFrom = `${shiftDay(monday, offset).slice(0, 7)}-01`;
    const objective = objectiveOfMonth.get(monthFrom) ?? null;
    if (objective === null) return { objectiveMinor: null };
    total += objective / daysIn(monthFrom);
  }
  return { objectiveMinor: Math.round(total) };
}

/** The first days of the months the week from `monday` touches: one, or two across a month's end. */
export function monthsOfWeek(monday: string): readonly string[] {
  const first = `${monday.slice(0, 7)}-01`;
  const last = `${shiftDay(monday, 6).slice(0, 7)}-01`;
  return first === last ? [first] : [first, last];
}
