const DAY_MS = 86_400_000;

const shift = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The calendar day and the hour of `at` in `timeZone`, and its day of the week (Monday 1 … Sunday 7). */
export function wallOf(
  at: Date,
  timeZone: string,
): { readonly day: string; readonly hour: number; readonly isoDay: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
  }).formatToParts(at);
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  const day = `${get('year')}-${get('month')}-${get('day')}`;
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return { day, hour: Number(get('hour')), isoDay: weekday === 0 ? 7 : weekday };
}

/** The instant `day` begins in `timeZone` (a midnight never falls in a change of time where the agency is). */
export function midnightIn(day: string, timeZone: string): Date {
  const wall = Date.parse(`${day}T00:00:00Z`);
  const offsetAt = (instant: number): number => {
    const { day: seen, hour } = wallOf(new Date(instant), timeZone);
    const minutes = new Date(instant).getUTCMinutes();
    return (Date.parse(`${seen}T00:00:00Z`) + hour * 3_600_000 + minutes * 60_000 - instant) / 60_000;
  };
  const guess = wall - offsetAt(wall) * 60_000;
  return new Date(wall - offsetAt(guess) * 60_000);
}

/** A week reviewed: its Monday, its instants in the agency's zone, and the week after it. */
export interface ReviewWeek {
  readonly monday: string;
  readonly from: Date;
  readonly to: Date;
  readonly next: { readonly from: Date; readonly to: Date };
}

export function reviewWeek(monday: string, timeZone: string): ReviewWeek {
  const nextMonday = shift(monday, 7);
  return {
    monday,
    from: midnightIn(monday, timeZone),
    to: midnightIn(nextMonday, timeZone),
    next: { from: midnightIn(nextMonday, timeZone), to: midnightIn(shift(monday, 14), timeZone) },
  };
}

/**
 * The week the job reviews at `now` (ADR 0194 § 1, item 2): the one just over, once Monday's `hour` has come in the
 * agency's zone; `null` before that hour on a Monday. Any later day of the week still names the week just over, so a
 * run missed on Monday is caught up.
 */
export function weekToReview(now: Date, timeZone: string, hour: number): string | null {
  const wall = wallOf(now, timeZone);
  if (wall.isoDay === 1 && wall.hour < hour) return null;
  return shift(wall.day, -(wall.isoDay - 1) - 7);
}
