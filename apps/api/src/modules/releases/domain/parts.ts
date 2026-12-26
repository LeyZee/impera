import {
  RELEASE_PARTS,
  type ReleaseAudience,
  type ReleasePartKind,
  type ReleasePartState,
  type ReleaseRemovalReason,
  type ReleaseSaying,
} from '@impera/contracts';

import {
  MassDmAlreadySent,
  MassDmWithoutPost,
  ReleaseHourRefused,
  ReleaseNotFound,
  ReleasePartMoved,
  ReleasePartNotOutYet,
} from './errors';

/*
 * What each gesture does to the parts of a release (ADR 0205), pure. A gesture gives back the parts it changes, and
 * only them; the store writes each one from the state it was read in, so that two gestures at once never cross.
 */

/** Where a part stands, as the rules read it. */
export interface PartStanding {
  readonly kind: ReleasePartKind;
  readonly state: ReleasePartState;
  readonly at: Date;
  readonly removalReason: ReleaseRemovalReason | null;
  readonly wasOnline: boolean;
  /** Impera asked Reveal for it, so something of it may be there even before it is said scheduled. */
  readonly sentByImpera: boolean;
}

/** A part moved by a gesture. */
export interface PartChange {
  readonly kind: ReleasePartKind;
  readonly from: ReleasePartState;
  readonly state: ReleasePartState;
  readonly removalReason: ReleaseRemovalReason | null;
  readonly wasOnline: boolean;
}

/** The Mass DM of a release for her fans announces its post; the trial one to visitors stands on its own. */
const announcesPost = (audience: ReleaseAudience): boolean => audience === 'fans';

/** What people who are not her subscribers see (§ 5): it stays soft. The story is always public. */
export const goesOutInPublic = (audience: ReleaseAudience, kind: ReleasePartKind): boolean =>
  audience === 'everyone' || kind === 'story';

function partOf(parts: readonly PartStanding[], kind: ReleasePartKind): PartStanding {
  const part = parts.find((one) => one.kind === kind);
  if (part === undefined) throw new ReleaseNotFound();
  return part;
}

const moved = (
  part: PartStanding,
  state: ReleasePartState,
  removalReason: ReleaseRemovalReason | null = null,
): PartChange => ({
  kind: part.kind,
  from: part.state,
  state,
  removalReason,
  wasOnline: part.wasOnline || part.state === 'online',
});

/** One yes: the parts named go out, the others are set aside. Every part still waits for the yes. */
export function approve(
  audience: ReleaseAudience,
  parts: readonly PartStanding[],
  chosen: readonly ReleasePartKind[],
  now: Date,
): PartChange[] {
  for (const kind of chosen) partOf(parts, kind);
  // A part she took back before the yes stays out of it.
  const waiting = parts.filter((part) => part.state !== 'removed');
  if (waiting.length === 0 || waiting.some((part) => part.state !== 'to_review'))
    throw new ReleasePartMoved();
  if (chosen.some((kind) => !waiting.some((part) => part.kind === kind))) throw new ReleasePartMoved();
  if (announcesPost(audience) && chosen.includes('mass_dm') && !chosen.includes('post'))
    throw new MassDmWithoutPost();
  if (waiting.some((part) => chosen.includes(part.kind) && part.at <= now))
    throw new ReleaseHourRefused('L’heure de cette partie est passée, choisis-en une autre');
  if (chosen.includes('mass_dm')) assertAfterPost(audience, waiting);
  return waiting.map((part) => moved(part, chosen.includes(part.kind) ? 'approved' : 'set_aside'));
}

/** The Mass DM that announces the post leaves after it. */
function assertAfterPost(audience: ReleaseAudience, parts: readonly PartStanding[]): void {
  const post = parts.find((part) => part.kind === 'post');
  const massDm = massDmBehind(parts);
  if (!announcesPost(audience) || post === undefined || massDm === null || !isGoingOut(post)) return;
  if (massDm.at <= post.at) throw new ReleaseHourRefused('Le Mass DM part après le post qu’il annonce');
}

/** Impera read it in Reveal, programmed at its hour: a part taken back in between stays taken back. */
export const programmed = (part: PartStanding): PartChange[] =>
  part.state === 'approved' ? [moved(part, 'scheduled')] : [];

/** What a person did or saw in Reveal, or what Impera read there. A post that did not go out takes back the Mass DM that announces it (§ 2). */
export function say(
  audience: ReleaseAudience,
  parts: readonly PartStanding[],
  kind: ReleasePartKind,
  said: ReleaseSaying,
  now: Date,
): PartChange[] {
  const part = partOf(parts, kind);
  switch (said) {
    case 'scheduled':
      // The post missed its evening and was programmed again: from `not_online`, once its hour is ahead.
      if (part.state !== 'approved' && part.state !== 'not_online') throw new ReleasePartMoved();
      if (part.at <= now)
        throw new ReleaseHourRefused('L’heure de cette partie est passée, choisis-en une autre');
      if (kind === 'mass_dm') assertAfterPost(audience, parts);
      return [moved(part, 'scheduled')];
    case 'online':
      if (part.state !== 'scheduled') throw new ReleasePartMoved();
      if (part.at > now) throw new ReleasePartNotOutYet();
      return [moved(part, 'online')];
    case 'not_online': {
      if (part.state !== 'scheduled') throw new ReleasePartMoved();
      if (part.at > now) throw new ReleasePartNotOutYet();
      const follower = kind === 'post' && announcesPost(audience) ? massDmBehind(parts) : null;
      return [
        moved(part, 'not_online'),
        // Not scheduled yet: nothing to delete, it waits for the post's new evening. Already gone: nothing to stop.
        ...(follower?.state === 'scheduled' && !hasLeft(follower, now)
          ? [moved(follower, 'removal_due', 'post_not_online')]
          : []),
      ];
    }
    case 'removed':
      if (part.state !== 'removal_due') throw new ReleasePartMoved();
      // Deleted because the post missed: it may announce it another evening, so it waits to be scheduled again.
      if (part.removalReason === 'post_not_online') return [moved(part, 'approved')];
      return [moved(part, 'removed', part.removalReason)];
  }
}

const massDmBehind = (parts: readonly PartStanding[]): PartStanding | null =>
  parts.find((part) => part.kind === 'mass_dm') ?? null;

/** One part taken back: out at once when nothing is in Reveal, else to delete there (§ 4). */
function takenBack(part: PartStanding, reason: 'withdrawn' | 'media_gone'): PartChange {
  // `removal_due` already, because the post missed: now for good. One that missed its hour may still sit in Reveal.
  const inReveal =
    part.sentByImpera ||
    part.state === 'scheduled' ||
    part.state === 'online' ||
    part.state === 'not_online' ||
    part.state === 'removal_due';
  return moved(part, inReveal ? 'removal_due' : 'removed', reason);
}

/**
 * She takes a part back, at any moment (§ 4). Her post takes the Mass DM that announces it, unless it already left. A
 * second touch changes nothing.
 */
export function withdraw(
  audience: ReleaseAudience,
  parts: readonly PartStanding[],
  kind: ReleasePartKind,
  now: Date,
): PartChange[] {
  const part = partOf(parts, kind);
  if (kind === 'mass_dm' && hasLeft(part, now)) throw new MassDmAlreadySent();
  const follower = kind === 'post' && announcesPost(audience) ? massDmBehind(parts) : null;
  const taken = [part, ...(follower !== null && !hasLeft(follower, now) ? [follower] : [])];
  return taken.filter((one) => !isTakenBack(one)).map((one) => takenBack(one, 'withdrawn'));
}

/**
 * The drop a release goes out with is gone: every part of it is taken back with it, by her (`withdrawn`) or by the
 * agency (`media_gone`). A Mass DM already received stays as it is, a second pass changes nothing.
 */
export function dropGone(
  parts: readonly PartStanding[],
  reason: 'withdrawn' | 'media_gone',
  now: Date,
): PartChange[] {
  return parts
    .filter((part) => !isTakenBack(part) && !(part.kind === 'mass_dm' && hasLeft(part, now)))
    .map((part) => takenBack(part, reason));
}

const isTakenBack = (part: PartStanding): boolean =>
  part.state === 'removed' || (part.state === 'removal_due' && part.removalReason !== 'post_not_online');

/** To delete in Reveal, and when the owner hears of it if nobody did (§ 4). */
export interface DueRemoval {
  readonly at: Date;
  readonly wasOnline: boolean;
  /** Since when it is to delete. */
  readonly since: Date;
}

/**
 * Whether the owner is told that a removal still waits: at once when the part is out there or its hour passed, else
 * halfway to its hour, so that the manager has the first half to do it and the owner the second.
 */
export function ownerHearsOf(removal: DueRemoval, now: Date): boolean {
  if (removal.wasOnline || removal.at <= now) return true;
  return now.getTime() >= (removal.since.getTime() + removal.at.getTime()) / 2;
}

/** A Mass DM whose hour passed while scheduled has most likely been received: it is not taken back. */
const hasLeft = (part: PartStanding, now: Date): boolean =>
  part.wasOnline || part.state === 'online' || (part.state === 'scheduled' && part.at <= now);

/** The states a part's text and hour may still change in; scheduled, a person changes it by hand in Reveal too. */
const TEXT_OPEN: readonly ReleasePartState[] = ['to_review', 'approved', 'scheduled', 'not_online'];
const HOUR_OPEN: readonly ReleasePartState[] = ['to_review', 'approved', 'not_online'];

/** Throws unless the part takes this new text or hour. The Mass DM that announces the post leaves after it. */
export function assertEditable(
  audience: ReleaseAudience,
  parts: readonly PartStanding[],
  kind: ReleasePartKind,
  edit: { readonly text: boolean; readonly at: Date | null },
  now: Date,
): void {
  const part = partOf(parts, kind);
  if (edit.text && !TEXT_OPEN.includes(part.state)) throw new ReleasePartMoved();
  if (edit.at === null) return;
  if (!HOUR_OPEN.includes(part.state)) throw new ReleasePartMoved();
  if (edit.at <= now) throw new ReleaseHourRefused('Choisis une heure à venir');
  const at = edit.at;
  if (kind === 'mass_dm')
    assertAfterPost(
      audience,
      parts.map((one) => (one.kind === kind ? { ...one, at } : one)),
    );
}

/** Her own words are taken while the part may still go out, or is about to. */
export function assertRewordable(parts: readonly PartStanding[], kind: ReleasePartKind): void {
  if (!TEXT_OPEN.includes(partOf(parts, kind).state)) throw new ReleasePartMoved();
}

const isGoingOut = (part: PartStanding): boolean =>
  part.state !== 'removed' && part.state !== 'set_aside' && part.state !== 'removal_due';

/** Scheduled, its hour passed, and nobody said whether it is online (§ 2). */
export const isUnconfirmed = (part: Pick<PartStanding, 'state' | 'at'>, now: Date): boolean =>
  part.state === 'scheduled' && part.at <= now;

/**
 * What a release asks of the agency, the most pressing first: 0, a part to delete in Reveal; 1, a part to confirm;
 * 2, a yes or a part to schedule; 3, nothing.
 */
export function urgencyOf(parts: readonly PartStanding[], now: Date): 0 | 1 | 2 | 3 {
  if (parts.some((part) => part.state === 'removal_due')) return 0;
  if (parts.some((part) => isUnconfirmed(part, now))) return 1;
  if (
    parts.some(
      (part) => part.state === 'to_review' || part.state === 'approved' || part.state === 'not_online',
    )
  )
    return 2;
  return 3;
}

/**
 * The order releases are read in: what goes out soonest first, by the hours their parts still hold (a part moves, the
 * release's day does not), then what already left, the latest first.
 */
export function bySoonestOut(now: Date): (a: readonly PartStanding[], b: readonly PartStanding[]) => number {
  const hoursOf = (parts: readonly PartStanding[]): number[] => {
    const held = parts.filter((part) => part.state !== 'set_aside' && part.state !== 'removed');
    return (held.length === 0 ? parts : held).map((part) => part.at.getTime());
  };
  const nextOf = (parts: readonly PartStanding[]): number =>
    Math.min(...hoursOf(parts).filter((hour) => hour > now.getTime()));
  return (a, b) => {
    const [nextA, nextB] = [nextOf(a), nextOf(b)];
    if (nextA !== nextB) return nextA < nextB ? -1 : 1;
    return nextA === Infinity ? Math.max(...hoursOf(b)) - Math.max(...hoursOf(a)) : 0;
  };
}

/** The order the parts go out in. */
export const byPartOrder = (a: { kind: ReleasePartKind }, b: { kind: ReleasePartKind }): number =>
  RELEASE_PARTS.indexOf(a.kind) - RELEASE_PARTS.indexOf(b.kind);
