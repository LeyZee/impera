import type { ArrivalRate } from '@impera/contracts';

import { addDays, calendarDayIn } from '../../scheduling/pure';

/** How long a new subscriber has to write before he counts as silent: a window of measure, the same for everyone. */
export const REPLY_HOURS = 48;
/** The days a comparison takes on each side: two whole weeks, so each weekday weighs the same. */
export const COMPARED_DAYS = 14;

/** A new subscriber as Impera saw him arrive: his conversation's first message, whoever wrote it. */
export interface Arrival {
  /** The day he arrived, in her zone. */
  readonly day: string;
  readonly arrivedAt: Date;
  /** The first words of his own; an opener is not. */
  readonly wroteAt: Date | null;
  /** The first ready-made opener he tapped. */
  readonly touchedAt: Date | null;
  /** The first message a person or the AI wrote him after that opener; an automation is nobody. */
  readonly answeredAt: Date | null;
  /** The welcome messages he had received when he wrote. */
  readonly welcomesBefore: number;
}

export interface Days {
  readonly from: string;
  readonly to: string;
}

/** The last day whose every subscriber has had his full delay. */
export function lastCompleteDay(now: Date, timeZone: string): string {
  return addDays(calendarDayIn(new Date(now.getTime() - REPLY_HOURS * 3_600_000), timeZone), -1);
}

const inTime = (at: Date | null, arrivedAt: Date): boolean =>
  at !== null && at.getTime() - arrivedAt.getTime() <= REPLY_HOURS * 3_600_000;

const lengthOf = (days: Days): number => (Date.parse(days.to) - Date.parse(days.from)) / 86_400_000 + 1;

/**
 * The share of the new subscribers of `days` who wrote. The platform's own count of them is the base when it has every
 * day: a fan Impera never saw is one who said nothing. It never goes below the fans seen.
 */
export function arrivalRate(
  days: Days,
  arrivals: readonly Arrival[],
  officialByDay: ReadonlyMap<string, number>,
): ArrivalRate {
  const seen = arrivals.filter((one) => one.day >= days.from && one.day <= days.to);
  const wroteAfter = { openers: 0, welcome_1: 0, welcome_2: 0, welcome_3: 0 };
  let wrote = 0;
  let touched = 0;
  let touchedAnswered = 0;
  for (const one of seen) {
    if (inTime(one.wroteAt, one.arrivedAt)) {
      wrote += 1;
      if (one.welcomesBefore <= 0) wroteAfter.openers += 1;
      else if (one.welcomesBefore === 1) wroteAfter.welcome_1 += 1;
      else if (one.welcomesBefore === 2) wroteAfter.welcome_2 += 1;
      else wroteAfter.welcome_3 += 1;
    } else if (inTime(one.touchedAt, one.arrivedAt)) {
      touched += 1;
      if (inTime(one.answeredAt, one.arrivedAt)) touchedAnswered += 1;
    }
  }
  const counts = [...officialByDay].filter(([day]) => day >= days.from && day <= days.to);
  const told = counts.length === lengthOf(days) ? counts.reduce((sum, [, n]) => sum + n, 0) : null;
  const official = told !== null && told >= seen.length;
  const arrived = official ? told : seen.length;
  return {
    ...days,
    arrived,
    official,
    wrote,
    touched,
    touchedAnswered,
    silent: arrived - wrote - touched,
    wroteAfter,
  };
}
