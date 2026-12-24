import { SuggestionIdSchema, type AgencySuggestion } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { weekEntriesOf } from './week-entries';

/* Invented suggestions of an invented creator. */
const ZONE = 'Europe/Paris';
const WEEK = '2026-11-02';
const id = (n: number) =>
  SuggestionIdSchema.parse(`0192f3a0-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`);
const base: AgencySuggestion = {
  id: id(1),
  week: WEEK,
  when: { kind: 'day', day: '2026-11-04' },
  minutes: null,
  category: 'post',
  title: 'Publication',
  purpose: null,
  essential: false,
  shootBrief: null,
  reelBrief: null,
  origin: 'agency',
  state: 'suggested',
  reason: null,
  decidedAt: null,
  createdAt: '2026-11-02T09:00:00.000Z',
  task: null,
};
const titlesOn = (items: readonly AgencySuggestion[], at: number): (string | undefined)[] =>
  weekEntriesOf(items, [], WEEK, ZONE).days[at]?.entries.map((one) =>
    one.kind === 'task' ? one.suggestion.title : undefined,
  ) ?? [];

describe('her week as seven days', () => {
  it('puts each proposal on its day, the ones without an hour first', () => {
    const live: AgencySuggestion = {
      ...base,
      id: id(2),
      title: 'Live',
      when: { kind: 'timed', startsAt: '2026-11-04T20:00:00.000Z', endsAt: '2026-11-04T21:00:00.000Z' },
    };
    expect(titlesOn([live, base], 2)).toEqual(['Publication', 'Live']);
    expect(titlesOn([live, base], 3)).toEqual([]);
  });

  it('follows a task she moved to another day', () => {
    const moved: AgencySuggestion = {
      ...base,
      state: 'accepted',
      task: { when: { kind: 'day', day: '2026-11-06' }, doneDays: 0, removed: false },
    };
    expect(titlesOn([moved], 2)).toEqual([]);
    expect(titlesOn([moved], 4)).toEqual(['Publication']);
  });

  it('repeats a routine on each of its weekdays', () => {
    const routine: AgencySuggestion = { ...base, when: { kind: 'routine', weekdays: [1, 7] } };
    expect([0, 1, 6].map((at) => titlesOn([routine], at).length)).toEqual([1, 0, 1]);
  });

  it('keeps out of the grid what has no day and what she refused', () => {
    const undated: AgencySuggestion = { ...base, when: null };
    const refused: AgencySuggestion = { ...base, id: id(3), state: 'declined' };
    const week = weekEntriesOf([undated, refused], [], WEEK, ZONE);
    expect(week.undated).toEqual([undated]);
    expect(week.refused).toEqual([refused]);
    expect(week.days.every((day) => day.entries.length === 0)).toBe(true);
  });
});
