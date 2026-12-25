import { and, eq, schema, sql, withAdmin, type Database } from '@impera/db';

import { addDays, calendarDayIn, wallClockToInstant } from '../../../scheduling/pure';
import { availabilityWindows, type Interval } from '../../domain/availability';
import { firstPlacement, freeParts } from '../../domain/placement';

import { availabilityOf } from './rows';

const tasks = schema.creatorTasks;
const availabilities = schema.creatorAvailabilities;

/** How far ahead a cam looks for room in her dispos cam: two weeks, as a shoot does. */
const CAM_HORIZON_DAYS = 14;

/**
 * Her dispos cam from `asked` and her timed tasks over them, two weeks ahead; null for no such creator. `after`, one of
 * her days, closes everything up to its end. The one door of both reads below through the service role (ADR 0087 § 5).
 */
async function hersFrom(
  adminDb: Database,
  creatorId: string,
  asked: Date,
  after: string | null,
): Promise<{
  readonly from: Date;
  readonly timeZone: string;
  readonly windows: readonly Interval[];
  readonly hers: readonly Interval[];
} | null> {
  return withAdmin(adminDb, async (tx) => {
    const [creator] = await tx
      .select({ timeZone: schema.creators.timezone })
      .from(schema.creators)
      .where(eq(schema.creators.id, creatorId));
    if (creator === undefined) return null;
    const reopens = after === null ? null : wallClockToInstant(addDays(after, 1), 0, creator.timeZone);
    const from = reopens !== null && reopens > asked ? reopens : asked;
    const today = calendarDayIn(from, creator.timeZone);
    const open = await tx
      .select()
      .from(availabilities)
      .where(
        and(
          eq(availabilities.creatorId, creatorId),
          eq(availabilities.opensTo, 'cam'),
          sql`${availabilities.archivedAt} is null`,
        ),
      );
    // The day before too: a dispo cam of last night may run past midnight.
    const windows = availabilityWindows(
      open.map(availabilityOf),
      addDays(today, -1),
      addDays(today, CAM_HORIZON_DAYS),
      creator.timeZone,
    );
    const until = windows.reduce(
      (latest, window) => Math.max(latest, window.endsAt.getTime()),
      from.getTime(),
    );
    const timed = await tx
      .select({ startsAt: tasks.startsAt, endsAt: tasks.endsAt })
      .from(tasks)
      .where(
        and(
          eq(tasks.creatorId, creatorId),
          eq(tasks.kind, 'timed'),
          sql`${tasks.archivedAt} is null and ${tasks.startsAt} < ${new Date(until)} and ${tasks.endsAt} > ${from}`,
        ),
      );
    const hers = timed.flatMap((row) =>
      row.startsAt === null || row.endsAt === null ? [] : [{ startsAt: row.startsAt, endsAt: row.endsAt }],
    );
    return { from, timeZone: creator.timeZone, windows, hers };
  });
}

/**
 * The first room of `minutes` in her dispos cam from `from` (ADR 0159 § 5): wholly inside a dispo she opened to a
 * fan's cam, over none of her timed tasks nor of `busy` (the cams already booked, her absence), on the quarter hour.
 * Null when none has room in two weeks. `after`, one of her days, closes everything up to its end: the last day of an
 * absence. On the owner's connection in one door, bounded to her by `creator_id` in every query: her dispos and tasks
 * have no policy for the server's own reads, and the caller has already decided it may read her.
 */
export function createCamRoomReader(adminDb: Database): (
  creatorId: string,
  ask: {
    readonly minutes: number;
    readonly from: Date;
    readonly busy: readonly Interval[];
    readonly after: string | null;
  },
) => Promise<Interval | null> {
  return async (creatorId, { minutes, busy, after, from }) => {
    const read = await hersFrom(adminDb, creatorId, from, after);
    return read === null ? null : firstPlacement(minutes, read.windows, [...read.hers, ...busy], read.from);
  };
}

/**
 * Every free part of her dispos cam from `from`, two weeks ahead (ADR 0211): the same rules and the same door as the
 * first room. Never what keeps her busy, only what is left.
 */
export function createCamOpeningsReader(
  adminDb: Database,
): (
  creatorId: string,
  ask: { readonly from: Date; readonly busy: readonly Interval[] },
) => Promise<{ readonly timeZone: string; readonly parts: readonly Interval[] }> {
  return async (creatorId, { from, busy }) => {
    const read = await hersFrom(adminDb, creatorId, from, null);
    return read === null
      ? { timeZone: 'Europe/Paris', parts: [] }
      : { timeZone: read.timeZone, parts: freeParts(read.windows, [...read.hers, ...busy], read.from) };
  };
}
