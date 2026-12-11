import type { CalendarSlot, WeekToFill } from '@impera/contracts';

/**
 * The créneaux of the week to come still to fill, by creator (ADR 0194 § 2, item 9), from the calendar's own count
 * (`slotsToFill`, through the calendar's read): how many, their places, and their minutes with fewer chatters than
 * they want. Pure; a creator with nothing to fill is left out.
 */
export function weekToFill(toFill: readonly CalendarSlot[]): WeekToFill {
  const byCreator = new Map<string, WeekToFill['creators'][number]>();
  for (const slot of toFill) {
    const line = byCreator.get(slot.creatorId) ?? {
      creatorId: slot.creatorId,
      slots: 0,
      places: 0,
      openMinutes: 0,
    };
    line.slots += 1;
    line.places += slot.places;
    line.openMinutes += slot.open.reduce(
      (sum, gap) => sum + Math.round((Date.parse(gap.endsAt) - Date.parse(gap.startsAt)) / 60_000),
      0,
    );
    byCreator.set(slot.creatorId, line);
  }
  return {
    creators: [...byCreator.values()].sort((a, b) => b.places - a.places || b.openMinutes - a.openMinutes),
  };
}
