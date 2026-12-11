import { WeekShiftsSchema, type WeekShifts } from '@impera/contracts';

/** A shift as the week reads it: not cancelled, with its stop and its check-in. */
interface WeekShift {
  readonly memberId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly stoppedAt: Date | null;
  readonly checkedInAt: Date | null;
}

const MINUTE_MS = 60_000;

/**
 * Each chatter's shifts of a week (ADR 0194 § 2, item 7), pure: those that started in the week and are over at `now`.
 * Their minutes inside the week (to their end, which is the minute a stop set); late when taken after their start,
 * by whole minutes; missed when never taken. A shift under way or ahead counts nothing yet.
 */
export function weekShifts(
  shifts: readonly WeekShift[],
  range: { readonly from: Date; readonly to: Date },
  now: Date,
): WeekShifts {
  const members = new Map<
    string,
    { shifts: number; minutes: number; late: number; lateMinutes: number; missed: number }
  >();
  for (const shift of shifts) {
    if (shift.startsAt < range.from || shift.startsAt >= range.to || shift.endsAt > now) continue;
    const sums = members.get(shift.memberId) ?? { shifts: 0, minutes: 0, late: 0, lateMinutes: 0, missed: 0 };
    const end = shift.endsAt < range.to ? shift.endsAt : range.to;
    sums.shifts += 1;
    sums.minutes += Math.max(0, Math.floor((end.getTime() - shift.startsAt.getTime()) / MINUTE_MS));
    if (shift.checkedInAt === null) sums.missed += 1;
    else {
      const late = Math.floor((shift.checkedInAt.getTime() - shift.startsAt.getTime()) / MINUTE_MS);
      if (late >= 1) {
        sums.late += 1;
        sums.lateMinutes += late;
      }
    }
    members.set(shift.memberId, sums);
  }
  return WeekShiftsSchema.parse({
    members: [...members].map(([memberId, sums]) => ({ memberId, ...sums })),
  });
}
