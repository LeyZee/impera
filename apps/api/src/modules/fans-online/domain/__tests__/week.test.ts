import { CreatorIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { addDays, isoWeekday } from '../../../scheduling/pure';
import { fansOnlineOf, type CountFacts, type Quarter } from '../week';

const CREATOR = newId(CreatorIdSchema);
const HOUR = 3_600_000;
/** A Monday, invented as every count here; her clock is UTC. */
const MONDAY = '2026-11-02';

/** Four counts an hour, from `from` for `days` days: `online` says how many. */
function counted(
  from: string,
  days: number,
  online: (day: string, hour: number, week: number) => number | null,
): Quarter[] {
  return Array.from({ length: days * 96 }, (_, index) => {
    const day = addDays(from, Math.floor(index / 96));
    const hour = Math.floor((index % 96) / 4);
    const value = online(day, hour, Math.floor(index / 96 / 7));
    const at = new Date(Date.parse(`${from}T00:00:00Z`) + index * (HOUR / 4));
    return value === null ? [] : [{ at, day, hour, online: value }];
  }).flat();
}
const evening =
  (peak = 21) =>
  (_day: string, hour: number) =>
    hour === peak ? 40 : 10;

/** Read at `hourNow` of `today`, a minute after the last count unless said. */
function read(quarters: Quarter[], today: string, more: Partial<CountFacts> & { now?: Date } = {}) {
  const { now, ...facts } = more;
  return fansOnlineOf(
    CREATOR,
    {
      timeZone: 'UTC',
      today,
      hourNow: 0,
      since: quarters[0]?.day ?? null,
      quarters,
      massDms: [],
      refused: false,
      ...facts,
    },
    now ?? new Date((quarters.at(-1)?.at.getTime() ?? Date.parse(`${today}T00:00:00Z`)) + 60_000),
  );
}

describe('her fans online, by day and hour', () => {
  it('averages each hour over the weeks, and says the day they run over', () => {
    const quarters = counted(MONDAY, 14, (day, hour, week) =>
      hour === 21 ? (isoWeekday(day) === 7 ? 60 : 40) + week * 10 : 10,
    );
    const result = read(quarters, addDays(MONDAY, 14));
    expect(result).toMatchObject({ weeks: 2, since: MONDAY, answersOn: null, stoppedOn: null });
    expect(result.days[0]?.hours[21]).toBe(45);
    expect(result.days[6]?.hours[21]).toBe(65);
    expect(result.days.every((day) => day.clear)).toBe(true);
  });

  it('gives no answer before a whole week, and the day it comes', () => {
    // Begun on Monday at noon: that Monday has too many holes, the next one is the last awaited.
    const quarters = counted(MONDAY, 3, evening()).filter((one) => one.day !== MONDAY || one.hour >= 12);
    expect(read(quarters, addDays(MONDAY, 3))).toMatchObject({
      weeks: 0,
      days: [],
      answersOn: addDays(MONDAY, 8),
    });
    // A Monday begun at two in the morning counts.
    const early = counted(MONDAY, 3, evening()).filter((one) => one.day !== MONDAY || one.hour >= 2);
    expect(read(early, addDays(MONDAY, 3)).answersOn).toBe(addDays(MONDAY, 7));
    // On the last day, at noon with every hour read, the answer comes tomorrow; with the morning missed, in a week.
    const sunday = counted(MONDAY, 7, evening()).filter(
      (one) => one.day !== addDays(MONDAY, 6) || one.hour < 12,
    );
    expect(read(sunday, addDays(MONDAY, 6), { hourNow: 12 }).answersOn).toBe(addDays(MONDAY, 7));
    const late = sunday.filter((one) => one.day !== addDays(MONDAY, 6) || one.hour >= 8);
    expect(read(late, addDays(MONDAY, 6), { hourNow: 12 }).answersOn).toBe(addDays(MONDAY, 14));
  });

  it('never takes an hour not read for an empty one', () => {
    const quarters = counted(MONDAY, 7, (day, hour) => (day === MONDAY && hour === 21 ? null : 40));
    const result = read(quarters, addDays(MONDAY, 7));
    expect(result.days[0]?.hours[21]).toBeNull();
    // A day with too many holes leaves the averages whole.
    const holes = counted(MONDAY, 14, (day, hour, week) =>
      week === 1 && hour < 12 ? null : hour === 21 ? 40 : 10,
    );
    expect(read(holes, addDays(MONDAY, 14))).toMatchObject({ weeks: 1 });
  });

  it('sets the hour after a Mass DM apart', () => {
    const quarters = counted(MONDAY, 7, (day, hour) =>
      day === MONDAY && hour === 18 ? 90 : evening()(day, hour),
    );
    const at = (hour: string) => new Date(`${MONDAY}T${hour}:00Z`);
    expect(read(quarters, addDays(MONDAY, 7)).days[0]?.hours[18]).toBe(90);
    expect(read(quarters, addDays(MONDAY, 7), { massDms: [at('18:00')] }).days[0]?.hours[18]).toBeNull();
    // Gone at half past: the first half of the hour still speaks.
    const half = read(quarters, addDays(MONDAY, 7), { massDms: [at('18:30')] }).days[0]?.hours;
    expect([half?.[18], half?.[19]]).toEqual([90, 10]);
  });

  it('says when no hour stands out from one week to the next, day by day', () => {
    const quarters = counted(MONDAY, 28, (day, hour, week) =>
      hour === (isoWeekday(day) === 1 ? [9, 13, 17, 22][week] : 21 + (week % 2)) ? 40 : 10,
    );
    const { days, weeks } = read(quarters, addDays(MONDAY, 28));
    expect(weeks).toBe(4);
    expect(days.map((day) => day.clear)).toEqual([false, true, true, true, true, true, true]);
    // Nobody at all is no answer either.
    expect(
      read(
        counted(MONDAY, 7, () => 0),
        addDays(MONDAY, 7),
      ).days[0]?.clear,
    ).toBe(false);
  });

  it('keeps what it counted when the count stops, and says since when', () => {
    const quarters = counted(MONDAY, 7, evening());
    const later = new Date(Date.parse(`${MONDAY}T00:00:00Z`) + 10 * 24 * HOUR);
    expect(read(quarters, addDays(MONDAY, 10), { now: later, refused: true })).toMatchObject({
      weeks: 1,
      stoppedOn: addDays(MONDAY, 6),
      refused: true,
    });
    // Stopped before a whole week: no day is promised.
    expect(read(counted(MONDAY, 3, evening()), addDays(MONDAY, 10), { now: later })).toMatchObject({
      weeks: 0,
      answersOn: null,
      stoppedOn: addDays(MONDAY, 2),
    });
  });

  it('has nothing to say before the first count', () => {
    expect(read([], MONDAY)).toMatchObject({ since: null, answersOn: null, stoppedOn: null, weeks: 0 });
  });
});
