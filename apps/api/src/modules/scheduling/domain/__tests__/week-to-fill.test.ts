import { CreatorIdSchema, newId, PlatformAccountIdSchema, type CalendarSlot } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { weekToFill } from '../week-to-fill';

// Invented creators and hours (ADR 0010).
const ANNA = newId(CreatorIdSchema);
const INES = newId(CreatorIdSchema);
const at = (hour: number) => new Date(Date.UTC(2026, 10, 16, hour)).toISOString();

const slot = (creatorId: string, places: number, open: [number, number][]): CalendarSlot => ({
  platformAccountId: newId(PlatformAccountIdSchema),
  creatorId: CreatorIdSchema.parse(creatorId),
  startsAt: at(open[0]?.[0] ?? 0),
  endsAt: at(open.at(-1)?.[1] ?? 0),
  seats: places === 2 ? 2 : 1,
  places,
  open: open.map(([from, to]) => ({ startsAt: at(from), endsAt: at(to) })),
});

describe('weekToFill (ADR 0194 § 2, item 9)', () => {
  it('counts each creator’s créneaux, places and open minutes, the most places first', () => {
    expect(
      weekToFill([
        slot(ANNA, 1, [[6, 10]]),
        slot(INES, 2, [[12, 18]]),
        slot(ANNA, 1, [
          [14, 15],
          [17, 18],
        ]),
      ]),
    ).toEqual({
      creators: [
        { creatorId: ANNA, slots: 2, places: 2, openMinutes: 240 + 120 },
        { creatorId: INES, slots: 1, places: 2, openMinutes: 360 },
      ],
    });
  });

  it('says nothing of a week with nothing to fill', () => {
    expect(weekToFill([])).toEqual({ creators: [] });
  });
});
