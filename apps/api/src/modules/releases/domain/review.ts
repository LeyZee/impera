import type {
  HerReleaseReview,
  ReleaseAudience,
  ReleaseId,
  ReleaseReview,
  ReleaseReviewPart,
} from '@impera/contracts';

import type { PartStanding } from './parts';

/*
 * What followed a release (ADR 0205 § 8), pure: who wrote after its story or its Mass DM, and what they bought. It
 * counts what came after, never what the release caused. No fan leaves this file: counts and sums only.
 */

const DAY_MS = 86_400_000;
/** How many releases the chart shows, this one included. */
export const CHARTED = 6;
/** Under this many releases before it, « d'habitude » would be the chance of one evening. */
const USUAL_FROM = 3;
/** A review older than this has nothing left to say on the screens of the day. */
const SHOWN_DAYS = 30;

export interface ReviewedRelease {
  readonly id: ReleaseId;
  readonly title: string;
  readonly day: string;
  readonly audience: ReleaseAudience;
  readonly parts: readonly Pick<PartStanding, 'kind' | 'state' | 'at' | 'wasOnline'>[];
}

/** The time a release is given: from its first part online to its last day, or to the next release. */
export interface ReviewWindow {
  readonly release: ReviewedRelease;
  readonly from: Date;
  readonly to: Date;
  readonly storyAt: Date | null;
  readonly massDmAt: Date | null;
}

/** A fan who reacted: when he first answered the story, when he first wrote after the Mass DM. */
export interface Reaction {
  readonly fan: string;
  readonly storyAt: Date | null;
  readonly massDmAt: Date | null;
  /** The last time he had written before the release; `null` when Impera knows of none. */
  readonly lastBefore: Date | null;
}

export interface Purchase {
  readonly fan: string;
  readonly at: Date;
  readonly netMinor: number;
  readonly refundedMinor: number;
}

/** One release and what was read of its days. */
export interface ReviewReading {
  readonly window: ReviewWindow;
  readonly reactions: readonly Reaction[];
  /** `null`: her sales are not read to the end of these days, or not in euros. */
  readonly purchases: readonly Purchase[] | null;
  /** `null`: a day of it is not known. */
  readonly unsubscribed: number | null;
}

export interface MessagesReading {
  /** The last time each of her accounts was read, the oldest of them. */
  readonly lastReadAt: Date | null;
  /** Impera still has what it needs to read them. */
  readonly live: boolean;
}

const wentOnline = (part: ReviewedRelease['parts'][number]): boolean =>
  part.state === 'online' || part.wasOnline;

/**
 * The time of each release a person said online, the oldest first. The next one closes the one before, so that a
 * message or a purchase counts for a single release, the last.
 */
export function windowsOf(releases: readonly ReviewedRelease[], days: number): ReviewWindow[] {
  const started = releases
    .flatMap((release) => {
      const atOf = (kind: 'story' | 'mass_dm'): Date | null =>
        release.parts.find((part) => part.kind === kind && wentOnline(part))?.at ?? null;
      const storyAt = atOf('story');
      const massDmAt = atOf('mass_dm');
      const times = [storyAt, massDmAt].flatMap((at) => (at === null ? [] : [at.getTime()]));
      return times.length === 0 ? [] : [{ release, storyAt, massDmAt, from: new Date(Math.min(...times)) }];
    })
    .toSorted((a, b) => a.from.getTime() - b.from.getTime());
  return started.map((one, index) => {
    const end = one.from.getTime() + days * DAY_MS;
    const next = started[index + 1]?.from.getTime() ?? end;
    return { ...one, to: new Date(Math.min(end, next)) };
  });
}

/** The releases to read for a review: the last one for her fans, still recent, and those its chart compares it with. */
export function windowsToRead(windows: readonly ReviewWindow[], now: Date): readonly ReviewWindow[] {
  const last = windows.at(-1);
  if (last?.release.audience !== 'fans') return [];
  if (last.from > now || now.getTime() - last.from.getTime() > SHOWN_DAYS * DAY_MS) return [];
  return windows.filter((one) => one.release.audience === 'fans').slice(-CHARTED);
}

/** The middle value; between two, their mean rounded down. `null` under `USUAL_FROM` of them. */
function usualOf(values: readonly number[]): number | null {
  if (values.length < USUAL_FROM) return null;
  const ordered = values.toSorted((a, b) => a - b);
  const middle = ordered.slice(Math.ceil(ordered.length / 2) - 1, Math.floor(ordered.length / 2) + 1);
  return Math.floor(middle.reduce((sum, one) => sum + one, 0) / middle.length);
}

const firstOf = (one: Reaction): number =>
  Math.min(one.storyAt?.getTime() ?? Infinity, one.massDmAt?.getTime() ?? Infinity);

interface Money {
  readonly buyers: number;
  readonly netMinor: number;
  readonly refundedMinor: number;
  /** The part each buyer had last reacted to when he first bought. */
  readonly after: { readonly story: number; readonly mass_dm: number };
}

/** What those who reacted bought afterwards, never before. */
function moneyOf({ reactions, purchases }: ReviewReading): Money | null {
  if (purchases === null) return null;
  const byFan = new Map(reactions.map((one) => [one.fan, one]));
  const seen = new Set<string>();
  const after = { story: 0, mass_dm: 0 };
  let netMinor = 0;
  let refundedMinor = 0;
  for (const purchase of purchases.toSorted((a, b) => a.at.getTime() - b.at.getTime())) {
    const who = byFan.get(purchase.fan);
    if (who === undefined || purchase.at.getTime() < firstOf(who)) continue;
    netMinor += purchase.netMinor - purchase.refundedMinor;
    refundedMinor += purchase.refundedMinor;
    if (seen.has(purchase.fan)) continue;
    seen.add(purchase.fan);
    const story = who.storyAt !== null && who.storyAt <= purchase.at ? who.storyAt.getTime() : -Infinity;
    const massDm = who.massDmAt !== null && who.massDmAt <= purchase.at ? who.massDmAt.getTime() : -Infinity;
    after[massDm >= story ? 'mass_dm' : 'story'] += 1;
  }
  return { buyers: seen.size, netMinor, refundedMinor, after };
}

function partStateOf(part: ReviewedRelease['parts'][number]): ReleaseReviewPart['state'] {
  if (wentOnline(part)) return 'counted';
  if (part.state === 'set_aside') return 'set_aside';
  return ['not_online', 'removal_due', 'removed'].includes(part.state) ? 'not_online' : 'unconfirmed';
}

export function reviewState(to: Date, messages: MessagesReading, now: Date): ReleaseReview['state'] {
  if (messages.lastReadAt !== null && messages.lastReadAt >= to) return 'done';
  return now < to || messages.live ? 'running' : 'stopped';
}

export interface ReviewOf {
  readonly days: number;
  readonly quietDays: number | null;
  readonly messages: MessagesReading;
}

const quietAmong = (reactions: readonly Reaction[], from: Date, quietDays: number | null): number | null =>
  quietDays === null
    ? null
    : reactions.filter(
        (one) => one.lastBefore !== null && one.lastBefore.getTime() < from.getTime() - quietDays * DAY_MS,
      ).length;

/** The review of the last of these releases, the others before it as its measure. */
export function reviewOf(
  readings: readonly ReviewReading[],
  { days, quietDays, messages }: ReviewOf,
  now: Date,
): Omit<ReleaseReview, 'creatorId' | 'creatorName'> | null {
  const reading = readings.at(-1);
  if (reading === undefined) return null;
  const { window, reactions } = reading;
  const { release } = window;
  const state = reviewState(window.to, messages, now);
  // A sum still moving, or read in part, would be taken for the result.
  const money = state === 'done' ? moneyOf(reading) : null;
  const before = readings.slice(0, -1);
  const charted = before.flatMap((one) => {
    const sold = moneyOf(one);
    return sold === null ? [] : [{ release: one.window.release, sold }];
  });
  const usualNetMinor = usualOf(charted.map((one) => one.sold.netMinor));
  const usualGone = usualOf(before.flatMap((one) => (one.unsubscribed === null ? [] : [one.unsubscribed])));
  const parts = release.parts.flatMap((part): ReleaseReviewPart[] => {
    const { kind } = part;
    if (kind === 'post') return [];
    const reacted = reactions.filter((one) => (kind === 'story' ? one.storyAt : one.massDmAt) !== null);
    return [
      {
        kind,
        state: partStateOf(part),
        wrote: reacted.length,
        quiet: quietAmong(reacted, window.from, quietDays),
        bought: money === null ? null : money.after[kind],
      },
    ];
  });
  return {
    releaseId: release.id,
    title: release.title,
    days,
    state,
    endsAt: window.to.toISOString(),
    lastReadAt: messages.lastReadAt?.toISOString() ?? null,
    wrote: reactions.length,
    both: reactions.filter((one) => one.storyAt !== null && one.massDmAt !== null).length,
    parts,
    money:
      money === null
        ? null
        : { buyers: money.buyers, netMinor: money.netMinor, refundedMinor: money.refundedMinor },
    unsubscribed:
      state !== 'done' || reading.unsubscribed === null || usualGone === null
        ? null
        : { count: reading.unsubscribed, usual: usualGone },
    history:
      money === null || usualNetMinor === null
        ? null
        : {
            usualNetMinor,
            releases: [...charted, { release, sold: money }].map(({ release: one, sold }) => ({
              title: one.title,
              day: one.day,
              netMinor: sold.netMinor,
              buyers: sold.buyers,
            })),
          },
  };
}

/** Hers: who wrote to her, once everything is read; nobody wrote, nothing is said. */
export function herReviewOf(
  reading: ReviewReading | undefined,
  { days, quietDays, messages }: ReviewOf,
  now: Date,
): HerReleaseReview | null {
  if (reading === undefined || reading.reactions.length === 0) return null;
  const { window, reactions } = reading;
  if (reviewState(window.to, messages, now) !== 'done') return null;
  return {
    title: window.release.title,
    days,
    wrote: reactions.length,
    quiet: quietAmong(reactions, window.from, quietDays),
  };
}
