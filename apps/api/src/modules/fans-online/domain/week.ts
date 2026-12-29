import {
  FANS_ONLINE_WEEKS_MAX,
  type CreatorId,
  type FansOnline,
  type FansOnlineDay,
} from '@impera/contracts';

import { addDays, isoWeekday } from '../../scheduling/pure';

/*
 * Her week, hour by hour, out of the counts (« Ses fans en ligne », 26/12/2026). An hour not read is a hole, never a
 * zero: it enters no average, and a day with too many holes enters none either.
 */

const HOUR_MS = 3_600_000;
const HOURS_A_DAY = 24;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Days a reading goes back: the weeks of the average. */
export const WINDOW_DAYS = FANS_ONLINE_WEEKS_MAX * WEEKDAYS.length;
/** A Mass DM brings fans online by itself: counted, it would always prove its own hour right. */
const SET_APART_MS = HOUR_MS;
/** A day is counted with at most this many of its hours missing (a restart, the platform down, the hour of a clock change). */
const HOLES_MAX = 4;
/** Two weeks agree when their strongest hours are this close. */
const SAME_HOUR = 1;
/** Without a count for this long, the count has stopped. */
const STOPPED_MS = HOURS_A_DAY * HOUR_MS;

/** One quarter of an hour, on her clock; `online` adds up her accounts. */
export interface Quarter {
  readonly at: Date;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  readonly hour: number;
  readonly online: number;
}

export interface CountFacts {
  readonly timeZone: string;
  /** Her day now. */
  readonly today: string;
  /** Her hour now. */
  readonly hourNow: number;
  /** Her first day ever counted. */
  readonly since: string | null;
  /** The last weeks up to the last count, in order. */
  readonly quarters: readonly Quarter[];
  /** When her Mass DMs went out. */
  readonly massDms: readonly Date[];
  /** Whether the platform refused the key after the last count. */
  readonly refused: boolean;
}

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** The first of the strongest hours; `null` when nobody was ever there. */
function strongestHour(hours: readonly (number | null)[]): number | null {
  const most = Math.max(...hours.map((value) => value ?? 0));
  return most === 0 ? null : hours.indexOf(most);
}

function groupBy<T, K>(items: readonly T[], keyOf: (item: T) => K): ReadonlyMap<K, readonly T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const group = groups.get(keyOf(item));
    if (group === undefined) groups.set(keyOf(item), [item]);
    else group.push(item);
  }
  return groups;
}

interface CountedDay {
  readonly day: string;
  /** Its hours read, those set apart too. */
  readonly read: number;
  readonly hours: readonly (number | null)[];
}

function dayByDay({ quarters, massDms }: CountFacts): CountedDay[] {
  const starts = massDms.map((at) => at.getTime());
  const apart = (at: number): boolean => starts.some((start) => at >= start && at < start + SET_APART_MS);
  const days = groupBy(quarters, (quarter) => quarter.day);
  return [...days].map(([day, ofDay]) => {
    const byHour = groupBy(ofDay, (quarter) => quarter.hour);
    return {
      day,
      read: byHour.size,
      hours: Array.from({ length: HOURS_A_DAY }, (_, hour) => {
        const kept = (byHour.get(hour) ?? []).filter((quarter) => !apart(quarter.at.getTime()));
        return kept.length === 0 ? null : mean(kept.map((quarter) => quarter.online));
      }),
    };
  });
}

/** One day of the week over its weeks. */
function averageOf(days: readonly CountedDay[]): FansOnlineDay {
  const hours = Array.from({ length: HOURS_A_DAY }, (_, hour) => {
    const values = days.flatMap((day) => day.hours[hour] ?? []);
    return values.length === 0 ? null : mean(values);
  });
  const top = strongestHour(hours);
  const agreeing = days.filter((day) => {
    const own = strongestHour(day.hours);
    return top !== null && own !== null && Math.abs(own - top) <= SAME_HOUR;
  });
  return {
    hours: hours.map((value) => (value === null ? null : Math.round(value))),
    clear: agreeing.length * 2 > days.length,
  };
}

/** The day every weekday will have been counted once, when nothing stops. */
function answersOn(facts: CountFacts, missing: readonly number[], todayRead: number): string {
  // Today still counts when it has not missed too much already.
  const from = facts.hourNow - todayRead <= HOLES_MAX ? facts.today : addDays(facts.today, 1);
  const next = WEEKDAYS.map((offset) => addDays(from, offset - 1));
  const last = next.filter((day) => missing.includes(isoWeekday(day))).at(-1) ?? facts.today;
  return addDays(last, 1);
}

export function fansOnlineOf(creatorId: CreatorId, facts: CountFacts, now: Date): FansOnline {
  const days = dayByDay(facts);
  const lastQuarter = facts.quarters.at(-1);
  const stopped = lastQuarter !== undefined && now.getTime() - lastQuarter.at.getTime() >= STOPPED_MS;
  const whole = days.filter((one) => one.day < facts.today && one.read >= HOURS_A_DAY - HOLES_MAX);
  const byWeekday = WEEKDAYS.map((weekday) => whole.filter((one) => isoWeekday(one.day) === weekday));
  const weeks = Math.min(FANS_ONLINE_WEEKS_MAX, ...byWeekday.map((ofWeekday) => ofWeekday.length));
  const missing = WEEKDAYS.filter((_, index) => byWeekday[index]?.length === 0);
  const todayRead = days.find((one) => one.day === facts.today)?.read ?? 0;
  return {
    creatorId,
    timeZone: facts.timeZone,
    since: facts.since,
    answersOn: facts.since === null || stopped || weeks > 0 ? null : answersOn(facts, missing, todayRead),
    stoppedOn: stopped ? lastQuarter.day : null,
    refused: facts.refused,
    weeks,
    days: weeks === 0 ? [] : byWeekday.map(averageOf),
  };
}
