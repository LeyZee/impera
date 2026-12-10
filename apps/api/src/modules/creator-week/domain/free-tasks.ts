import type { FreeTask } from '@impera/contracts';

import { addDays } from '../../scheduling/pure';

import { weekId } from './ids';

/** Every day of her week, Monday 1 to Sunday 7 (ISO). */
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7] as const;

/** One free task as it enters her agenda (`creator-tasks`, `WeekFrames.free`). */
export interface FreeTaskFrame {
  readonly id: string;
  readonly title: string;
  readonly purpose: string | null;
  readonly category: 'shoot' | 'socials';
  readonly when: { readonly day: string } | { readonly weekdays: readonly number[] };
}

/**
 * Her free tasks of a validated week in her agenda (onglet « Tournage », lot 2), each a suggestion she accepts or
 * declines like any other:
 * - « chaque semaine »: a task of her Monday;
 * - « la veille de chaque tournage »: a task the eve of each shooting day, the shooting day itself when the eve falls
 *   before her Monday;
 * - « chaque jour »: a routine of every day, suggested once for good (its id ignores the week), so that a routine she
 *   accepted or declined is never suggested again.
 * Ids drawn from her, the week, the words and the day: the same validation again writes nothing.
 */
export function freeTasksOf(
  creatorId: string,
  week: string,
  shootDays: readonly string[],
  tasks: readonly FreeTask[],
): FreeTaskFrame[] {
  return tasks.flatMap((task): FreeTaskFrame[] => {
    const words = { title: task.label, purpose: task.note };
    if (task.cadence === 'daily')
      return [
        {
          ...words,
          id: weekId('creator-week-free', creatorId, 'daily', task.label),
          category: 'socials',
          when: { weekdays: EVERY_DAY },
        },
      ];
    if (task.cadence === 'weekly')
      return [
        {
          ...words,
          id: weekId('creator-week-free', creatorId, week, 'weekly', task.label),
          category: 'socials',
          when: { day: week },
        },
      ];
    const days = new Set(shootDays.map((day) => (addDays(day, -1) < week ? day : addDays(day, -1))));
    return [...days].sort().map((day) => ({
      ...words,
      id: weekId('creator-week-free', creatorId, week, 'shoot_eve', task.label, day),
      category: 'shoot',
      when: { day },
    }));
  });
}
