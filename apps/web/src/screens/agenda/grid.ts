import type { CreatorAgenda, CreatorTask } from '@impera/contracts';

import { ownTimed, planOf, type DayPlan, type ProposedAt } from './model';

import { addDays, minuteOf, mondayOf } from '@/scheduling/time';

/*
 * Her Jour and Mois on a computer (CR-05 b2), pure: the timed suggestions of a day and the weeks of a month. Read in
 * her zone, the server's. Semaine is the one list of HerWeekList (ADR 0140, avenant du 10/12/2026).
 */

/** A timed suggestion on a day, placed in the grid like a task (dashed). */
export type TimedSuggestion = ProposedAt;

export function timedSuggestionsOf(plan: DayPlan, zone: string): TimedSuggestion[] {
  const timed: TimedSuggestion[] = [];
  for (const suggestion of plan.suggestions) {
    const { when } = suggestion;
    if (when?.kind !== 'timed') continue;
    const start = minuteOf(when.startsAt, zone);
    const length = Math.round((Date.parse(when.endsAt) - Date.parse(when.startsAt)) / 60_000);
    timed.push({ suggestion, start, end: start + length });
  }
  return timed;
}

/* ---- Mois ---- */

/** The first day of the month of `day`, moved by `count` months. */
export function monthOf(day: string, count = 0): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1 + count;
  const first = new Date(Date.UTC(year, month, 1));
  return first.toISOString().slice(0, 10);
}

/** The days a month grid shows: from the Monday of its first week to the Sunday of its last, five or six weeks. */
export function monthDays(day: string): string[] {
  const first = monthOf(day);
  const next = monthOf(day, 1);
  const start = mondayOf(first);
  const days: string[] = [];
  for (let one = start; one < next || days.length % 7 !== 0; one = addDays(one, 1)) days.push(one);
  return days;
}

/** The range of days the month grid reads: 35 or 42 days, within the 42 the server answers. */
export function monthRange(day: string): { readonly from: string; readonly to: string } {
  const days = monthDays(day);
  return { from: days[0] ?? day, to: days.at(-1) ?? day };
}

/** A line of a month cell: a timed task with its hour, a task of the day, or a suggestion (dashed). */
export interface MonthLine {
  readonly key: string;
  readonly title: string;
  readonly category: CreatorTask['category'];
  readonly start: number | null;
  readonly done: boolean;
  readonly proposed: boolean;
}

/**
 * What a month cell lists, hours first then the tasks of the day and her routine, by name as everywhere else (recette
 * visuelle 16/11, CRE-06).
 */
export function monthLinesOf(agenda: CreatorAgenda, day: string): MonthLine[] {
  const plan = planOf(agenda, day);
  const zone = agenda.timeZone;
  const timed: MonthLine[] = ownTimed(plan).map((item) => ({
    key: item.task.id,
    title: item.task.title,
    category: item.task.category,
    start: item.start,
    done: item.done,
    proposed: false,
  }));
  const proposed: MonthLine[] = plan.suggestions.map((suggestion) => ({
    key: suggestion.id,
    title: suggestion.title,
    category: suggestion.category,
    start: suggestion.when?.kind === 'timed' ? minuteOf(suggestion.when.startsAt, zone) : null,
    done: false,
    proposed: true,
  }));
  const ofDay: MonthLine[] = plan.todo.map((item) => ({
    key: item.task.id,
    title: item.task.title,
    category: item.task.category,
    start: null,
    done: item.done,
    proposed: false,
  }));
  return [...timed, ...proposed].sort((a, b) => (a.start ?? -1) - (b.start ?? -1)).concat(ofDay);
}

const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** « Novembre 2026 ». */
export function monthLabel(day: string): string {
  const label = MONTH.format(new Date(`${monthOf(day)}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
