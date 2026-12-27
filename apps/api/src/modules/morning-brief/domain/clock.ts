import { calendarDayAt } from '@impera/contracts';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export const shiftDay = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The hour `at` reads on a clock of `timeZone`, 0 to 23. */
export const hourAt = (at: Date, timeZone: string): number =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', hour: '2-digit' }).format(at));

/** The minute `day` begins in `timeZone`: looked for from an hour before the earliest zone to past the latest. */
export function dayStart(day: string, timeZone: string): Date {
  let before = Date.parse(`${day}T00:00:00Z`) - 15 * HOUR_MS;
  let within = before + 28 * HOUR_MS;
  while (within - before > 60_000) {
    const middle = before + Math.floor((within - before) / 120_000) * 60_000;
    if (calendarDayAt(new Date(middle), timeZone) >= day) within = middle;
    else before = middle;
  }
  return new Date(within);
}

/** The last day of the month holding `day`. */
export const monthEnd = (day: string): string =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** The instant `hour` strikes on `day` in `timeZone`, a change of time that day included. */
export function hourOn(day: string, hour: number, timeZone: string): Date {
  const at = new Date(dayStart(day, timeZone).getTime() + hour * HOUR_MS);
  return new Date(at.getTime() + (hour - hourAt(at, timeZone)) * HOUR_MS);
}
