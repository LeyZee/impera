import { MyShiftsSchema, type MyShift, type MyShifts } from '@impera/contracts';

import type { Fetch } from './session';

/**
 * The member's own shifts as the CRM reads them for Aujourd'hui (`GET /v1/scheduling/my-shifts`, EQ-12), read with the
 * CRM's session: the popup shows the shift to take, the panel the end coming and the report to do (maquette du 06/12).
 * Nothing is written from here.
 */

const READ_TIMEOUT_MS = 6000;
/** The panel says the end coming from this many minutes before it (maquette du 06/12). */
export const ENDING_WITHIN_MINUTES = 10;
const MINUTE_MS = 60_000;
/** Where the shift report is done: Aujourd'hui (EQ-12), from the panel and from the popup. */
export const REPORT_PATH = '/aujourdhui';

export async function readMyShifts(origin: string, fetchFn: Fetch = fetch): Promise<MyShifts | null> {
  try {
    const response = await fetchFn(`${origin}/v1/scheduling/my-shifts`, {
      credentials: 'include',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const parsed = MyShiftsSchema.safeParse(await response.json().catch(() => null));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Where the shift stands for the panel: its end coming, or ended with its report to do; `null` otherwise. */
export type ShiftEnd =
  { readonly kind: 'ending'; readonly minutes: number } | { readonly kind: 'ended'; readonly endsAt: string };

export function shiftEndOf(shifts: MyShifts | null, now: Date): ShiftEnd | null {
  if (shifts === null) return null;
  const { current, ended } = shifts;
  if (current !== null) {
    const left = Math.ceil((Date.parse(current.endsAt) - now.getTime()) / MINUTE_MS);
    // Another shift right after on the same creator: the end is not his end.
    const follows = shifts.next !== null && shifts.next.startsAt === current.endsAt;
    return left > 0 && left <= ENDING_WITHIN_MINUTES && !follows ? { kind: 'ending', minutes: left } : null;
  }
  return ended === null ? null : { kind: 'ended', endsAt: ended.endsAt };
}

/**
 * The shift the popup offers to take (maquette du 06/12): the one under way not taken yet, or the next one whose access
 * window is open. `null` when there is none, or the one under way is taken.
 */
export function shiftToTakeOf(shifts: MyShifts | null, now: Date): MyShift | null {
  if (shifts === null) return null;
  if (shifts.current !== null) return shifts.current.checkedInAt === null ? shifts.current : null;
  const next = shifts.next;
  if (next?.checkedInAt !== null) return null;
  return Date.parse(next.accessStartsAt) <= now.getTime() ? next : null;
}
