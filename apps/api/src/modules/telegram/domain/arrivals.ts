/** Who came into a channel (ADR 0206 § 9), pure: read to be counted, and kept nowhere. */

/** What Telegram says of a person in a chat, before and after a change. */
interface MemberState {
  readonly status: string;
  /** Said of a `restricted` person only, who may be in or out. */
  readonly is_member?: boolean | undefined;
}

const isInside = ({ status, is_member }: MemberState): boolean =>
  status === 'restricted' ? is_member === true : status !== 'left' && status !== 'kicked';

/** Whether the change is an arrival: out before, in after. A right given to a member is none. */
export function hasJoined(before: MemberState, after: MemberState): boolean {
  return !isInside(before) && isInside(after);
}

/** One line per invitation and hour; the time zone of a day is the reader's. */
export function arrivalsByHour(
  arrivals: readonly { readonly invite: string; readonly at: Date }[],
): { readonly invite: string; readonly hour: Date; readonly joined: number }[] {
  const counts = new Map<string, { invite: string; hour: Date; joined: number }>();
  for (const { invite, at } of arrivals) {
    const hour = new Date(at);
    hour.setUTCMinutes(0, 0, 0);
    const key = JSON.stringify([invite, hour]);
    const line = counts.get(key) ?? { invite, hour, joined: 0 };
    line.joined += 1;
    counts.set(key, line);
  }
  return [...counts.values()];
}
