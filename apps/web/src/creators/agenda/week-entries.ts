import type { AgencySuggestion } from '@impera/contracts';

import { followedOf, type Standing } from './model';

import type { RequestRow } from '@/creators/requests/model';
import { addDays, clockAt, dayOf, weekdayOf } from '@/scheduling/time';

/** One thing of her week on the grid: a task the agency proposed, or a content asked for that day. */
export type WeekEntry =
  | {
      readonly kind: 'task';
      readonly key: string;
      readonly suggestion: AgencySuggestion;
      readonly standing: Standing;
      /** « 14 h », or « dans la journée ». */
      readonly at: string;
    }
  | { readonly kind: 'content'; readonly key: string; readonly row: RequestRow };

export interface WeekDay {
  readonly day: string;
  readonly entries: readonly WeekEntry[];
}

export interface WeekEntries {
  readonly days: readonly WeekDay[];
  /** Without a day: she places it herself. */
  readonly undated: readonly AgencySuggestion[];
  /** Refused, or removed from her agenda since: out of the grid. */
  readonly refused: readonly AgencySuggestion[];
}

const FIRST = -1;

/**
 * Her week as seven days (« ok maquette », 23/12): each proposal on the day it falls now (where she placed or moved it),
 * each content on the day it is asked for, all-day things first then by hour. A routine is on each of its weekdays.
 */
export function weekEntriesOf(
  items: readonly AgencySuggestion[],
  requests: readonly RequestRow[],
  week: string,
  zone: string,
): WeekEntries {
  const placed = new Map<string, { readonly minute: number; readonly entry: WeekEntry }[]>();
  const put = (day: string, minute: number, entry: WeekEntry): void => {
    placed.set(day, [...(placed.get(day) ?? []), { minute, entry }]);
  };
  const days = Array.from({ length: 7 }, (_, at) => addDays(week, at));
  const undated: AgencySuggestion[] = [];
  const refused: AgencySuggestion[] = [];
  for (const suggestion of items) {
    const { standing } = followedOf(suggestion, zone);
    if (standing === 'declined' || standing === 'removed') {
      refused.push(suggestion);
      continue;
    }
    const when = suggestion.task?.when ?? suggestion.when;
    if (when === null) {
      undated.push(suggestion);
      continue;
    }
    const task = (day: string, minute: number, at: string): void => {
      put(day, minute, { kind: 'task', key: `${suggestion.id}·${day}`, suggestion, standing, at });
    };
    if (when.kind === 'timed')
      task(dayOf(when.startsAt, zone), Date.parse(when.startsAt) / 60_000, clockAt(when.startsAt, zone));
    else if (when.kind === 'day') task(when.day, FIRST, 'dans la journée');
    else for (const day of days) if (when.weekdays.includes(weekdayOf(day))) task(day, FIRST, 'routine');
  }
  for (const row of requests)
    put(row.request.dueOn, FIRST, { kind: 'content', key: `content·${row.request.id}`, row });
  return {
    days: days.map((day) => ({
      day,
      entries: (placed.get(day) ?? []).toSorted((a, b) => a.minute - b.minute).map((one) => one.entry),
    })),
    undated,
    refused,
  };
}
