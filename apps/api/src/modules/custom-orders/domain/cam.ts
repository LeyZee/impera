import {
  ageMutedOf,
  FanFlagsSchema,
  isPerMinute,
  type CamTimeRefusal,
  type CustomFormat,
  type CustomOrderDelays,
} from '@impera/contracts';

/**
 * Where a fan's cam falls (ADR 0159 § 5, Charles 26/11): only in a dispo cam she opened, over nothing of hers, never
 * during her absence. The code picks the hour, never the prompt; the fan hears it only once everything is paid.
 */

/**
 * Her cam delays, as Charles types them (règle 8 bis, never a value of the code): she is told, then gets ready, so a
 * cam never starts sooner than `noticeMinutes` after the question; a booked cam holds `marginMinutes` more on each
 * side; a cam that can start within `soonMinutes` is « tout de suite » for the fan, later it is another slot.
 */
export interface CamDelays {
  readonly noticeMinutes: number;
  readonly marginMinutes: number;
  readonly soonMinutes: number;
}

/** Her cam delays when all three are typed; null otherwise, and then no slot is proposed nor booked (Sécurité). */
export function camDelaysOf(delays: CustomOrderDelays | null): CamDelays | null {
  if (delays === null) return null;
  const { camNoticeMinutes, camMarginMinutes, camSoonMinutes } = delays;
  if (camNoticeMinutes === null || camMarginMinutes === null || camSoonMinutes === null) return null;
  return { noticeMinutes: camNoticeMinutes, marginMinutes: camMarginMinutes, soonMinutes: camSoonMinutes };
}

/** How many of her absences in a row the search steps over before it gives up. */
const CAM_ABSENCE_STEPS = 8;

const MINUTE_MS = 60_000;

export interface CamInterval {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** A cam's slot as the code proposes it: soon (« tout de suite ») or later. */
export interface CamSlot extends CamInterval {
  readonly soon: boolean;
}

/** A call and a video call take her live, so they fall in a dispo cam; anything else is made, not met. */
export const needsCamSlot = (format: CustomFormat | null): boolean => format !== null && isPerMinute(format);

/** The cams already booked as what a new one never falls on: each widened by the margin. */
export function bookedAsBusy(booked: readonly CamInterval[], marginMinutes: number): CamInterval[] {
  const margin = marginMinutes * MINUTE_MS;
  return booked.map((cam) => ({
    startsAt: new Date(cam.startsAt.getTime() - margin),
    endsAt: new Date(cam.endsAt.getTime() + margin),
  }));
}

/**
 * The hour her yes keeps for a fan who has not paid yet (ADR 0208), so that nobody else is promised it: `holdMinutes`
 * from her yes as Charles types it, or until the hour itself while it is empty. Null once nothing is kept any more.
 */
export function heldCam(
  agreed: { readonly startsAt: Date; readonly minutes: number; readonly decidedAt: Date },
  holdMinutes: number | null,
  now: Date,
): CamInterval | null {
  if (agreed.startsAt <= now) return null;
  if (holdMinutes !== null && agreed.decidedAt.getTime() + holdMinutes * MINUTE_MS <= now.getTime())
    return null;
  return {
    startsAt: agreed.startsAt,
    endsAt: new Date(agreed.startsAt.getTime() + agreed.minutes * MINUTE_MS),
  };
}

/**
 * A fan she is no longer pushed towards: his age in real doubt or a « Bloquer et signaler » decided (a weak signal
 * alone keeps the cam, Charles 10/12/2026), or « Ne plus lui écrire ». Unreadable flags count (fail closed).
 */
export function unreachable(flags: unknown): boolean {
  const read = FanFlagsSchema.safeParse(flags);
  return !read.success || ageMutedOf(flags) || read.data.doNotContact === true;
}

/** The cam an agreed hour makes, or why it is not kept: a person agreed it, so neither her dispos nor her delays count. */
export async function agreedCamAt(
  ports: Pick<CamSlotPorts, 'absence' | 'booked'>,
  startsAt: Date,
  minutes: number | null,
  now: Date,
): Promise<{ readonly cam: CamInterval } | { readonly refused: CamTimeRefusal }> {
  if (minutes === null) return { refused: 'minutes_unknown' };
  if (startsAt <= now) return { refused: 'past' };
  const endsAt = new Date(startsAt.getTime() + minutes * MINUTE_MS);
  const taken = (await ports.booked()).some((cam) => cam.startsAt < endsAt && cam.endsAt > startsAt);
  if (taken) return { refused: 'taken' };
  const away = (await ports.absence(startsAt)) ?? (await ports.absence(new Date(endsAt.getTime() - 1)));
  return away === null ? { cam: { startsAt, endsAt } } : { refused: 'away' };
}

export interface CamSlotPorts {
  /** Her first room of `minutes` in her dispos cam (`creator-tasks`), past the day `after` when given. */
  readonly room: (ask: {
    readonly minutes: number;
    readonly from: Date;
    readonly busy: readonly CamInterval[];
    readonly after: string | null;
  }) => Promise<CamInterval | null>;
  /** Her absence at an instant (`creator-limits`): its last day, or null. */
  readonly absence: (at: Date) => Promise<{ readonly until: string } | null>;
  /** The cams already booked with her. */
  readonly booked: () => Promise<readonly CamInterval[]>;
}

/**
 * The first slot of `minutes` for a fan's cam from `now`: in a dispo cam, after the notice, over nothing of hers nor
 * of a booked cam and its margin, never on a day of her absence. Null when none in two weeks, or when her delays
 * are not all typed: no hour is promised.
 */
export async function camSlotOf(
  ports: CamSlotPorts,
  minutes: number,
  now: Date,
  delays: CamDelays | null,
): Promise<CamSlot | null> {
  if (minutes <= 0 || delays === null) return null;
  const from = new Date(now.getTime() + delays.noticeMinutes * MINUTE_MS);
  const busy = bookedAsBusy(await ports.booked(), delays.marginMinutes);
  let after: string | null = null;
  for (let step = 0; step <= CAM_ABSENCE_STEPS; step += 1) {
    const room = await ports.room({ minutes, from, busy, after });
    if (room === null) return null;
    // Absences are whole days of hers: a cam that starts or ends on one waits for the day after it.
    const away =
      (await ports.absence(room.startsAt)) ?? (await ports.absence(new Date(room.endsAt.getTime() - 1)));
    if (away === null) {
      const soon = room.startsAt.getTime() - now.getTime() <= delays.soonMinutes * MINUTE_MS;
      return { startsAt: room.startsAt, endsAt: room.endsAt, soon };
    }
    if (after !== null && away.until <= after) return null;
    after = away.until;
  }
  return null;
}
