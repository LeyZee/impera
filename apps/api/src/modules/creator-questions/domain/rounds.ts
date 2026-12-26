import { calendarDayAt } from '@impera/contracts';

import { addDays, wallClockToInstant } from '../../scheduling/pure';

/**
 * When she is asked, pure (Charles, 24/12): at the moments she chose, so many a day at most, the most wanted first.
 * Nothing here holds a number of the agency: the maximum and the delay are typed by the owner, the moments by her.
 */

const HOUR_MS = 3_600_000;
/** A moment missed by more than this rings nothing: the worker was down, her next moment will ask. */
const RING_WINDOW_MS = 30 * 60_000;

export interface HerDay {
  readonly timeZone: string;
  /** Minutes of her day, in order; empty: no moment chosen. */
  readonly moments: readonly number[];
}

export interface WaitingQuestion {
  readonly id: string;
  readonly createdAt: Date;
  readonly laterUntil: Date | null;
  readonly fans: number;
}

const momentsOf = (her: HerDay, day: string): Date[] =>
  her.moments.map((minute) => wallClockToInstant(day, minute, her.timeZone));

/** Her first moment strictly after `at`; `null` without a moment. */
export function nextMoment(her: HerDay, at: Date): Date | null {
  const today = calendarDayAt(at, her.timeZone);
  return (
    [...momentsOf(her, today), ...momentsOf(her, addDays(today, 1))].find((moment) => moment > at) ?? null
  );
}

/** « Plus tard »: her next moment, or tomorrow when she has chosen none. */
export function laterUntil(her: HerDay, now: Date): Date {
  return (
    nextMoment(her, now) ?? wallClockToInstant(addDays(calendarDayAt(now, her.timeZone), 1), 0, her.timeZone)
  );
}

/** When a question reaches her: the first moment after it was asked or put aside; at once without a moment. */
export function reachesAt(her: HerDay, question: Pick<WaitingQuestion, 'createdAt' | 'laterUntil'>): Date {
  if (question.laterUntil !== null) return question.laterUntil;
  return nextMoment(her, question.createdAt) ?? question.createdAt;
}

/** What she is asked now: what has reached her, the most wanted first, never past her day's maximum. */
export function toAnswerNow<T extends WaitingQuestion>(
  her: HerDay,
  waiting: readonly T[],
  day: { readonly dailyMax: number | null; readonly settledToday: number; readonly away: boolean },
  now: Date,
): T[] {
  if (day.dailyMax === null || day.away) return [];
  return waiting
    .filter((question) => reachesAt(her, question) <= now)
    .sort((a, b) => b.fans - a.fans || a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, Math.max(0, day.dailyMax - day.settledToday));
}

/** The first moment of her tomorrow: when a full day leaves a question for the next. */
export function tomorrowsFirst(her: HerDay, now: Date): Date | null {
  return momentsOf(her, addDays(calendarDayAt(now, her.timeZone), 1))[0] ?? null;
}

/** Reached her long enough ago for the agency to hear of it; never while no delay is typed. */
export function isLate(
  her: HerDay,
  question: Pick<WaitingQuestion, 'createdAt' | 'laterUntil'>,
  lateAfterHours: number | null,
  now: Date,
): boolean {
  return (
    lateAfterHours !== null && now.getTime() - reachesAt(her, question).getTime() >= lateAfterHours * HOUR_MS
  );
}

/** Her phone rings then while she has chosen no hour: at the end of the afternoon. */
export const DEFAULT_MOMENTS: readonly number[] = [18 * 60];

/** The moment to ring for now, by its day and minute; `null` between two moments. */
export function ringingMoment(her: HerDay, now: Date): string | null {
  const day = calendarDayAt(now, her.timeZone);
  const minute = her.moments.findLast((one) => {
    const since = now.getTime() - wallClockToInstant(day, one, her.timeZone).getTime();
    return since >= 0 && since < RING_WINDOW_MS;
  });
  return minute === undefined ? null : `${day}:${String(minute)}`;
}
