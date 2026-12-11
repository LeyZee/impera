import type { UserId, WeekToFill } from '@impera/contracts';

import type { CreatorDirectory, PlanningStore } from '../domain/ports';
import { weekToFill } from '../domain/week-to-fill';

import type { CalendarService } from './calendar';

/**
 * The créneaux of the week to come still to fill (ADR 0194 § 2, item 9): the owner's alone, for his weekly review,
 * `null` for anyone else. His scope is read by the database (`planning.read`), then the calendar counts them as its
 * screen does, under the same policies.
 */
export async function readWeekToFill(
  deps: {
    readonly planning: Pick<PlanningStore, 'read'>;
    readonly calendar: CalendarService;
    readonly creators: CreatorDirectory;
  },
  userId: UserId,
  range: { readonly from: Date; readonly to: Date },
): Promise<WeekToFill | null> {
  const creatorIds = (await deps.creators.list()).map((creator) => creator.id);
  if (creatorIds.length === 0) return null;
  const scope = await deps.planning.read(userId, creatorIds, {
    from: range.from,
    to: new Date(range.from.getTime() + 1),
  });
  if (scope.scope !== 'owner') return null;
  const calendar = await deps.calendar.calendar(userId, {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
  });
  return weekToFill(calendar.agency?.toFill ?? []);
}
