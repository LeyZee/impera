import type {
  ReleaseAudience,
  ReleasePartKind,
  ReleasePublishing,
  ReleaseSendingFailure,
  ReleaseSendingStep,
} from '@impera/contracts';

import type { PartStanding } from './parts';

/*
 * What Impera programs at Reveal by itself (ADR 0205, avenant du 26/12/2026 au soir), pure: which part it may take, when
 * it gives one back to a person, and when it looks whether one is out.
 */

/** The only list a Mass DM leaves to. Another one is a change of code, on Charles's written word. */
export const MASS_DM_LIST = 'test';

const MINUTE_MS = 60_000;
/** A part that still lacks something this close to its hour goes back to a person, who has the time to do it. */
const HAND_BACK_MS = 60 * MINUTE_MS;
/** How long after its hour a part Reveal does not show is said not online. */
const SEEN_WITHIN_MS = 15 * MINUTE_MS;
/** A row left mid-call this long (the server's switch turned off) no longer holds the part's text. */
const HELD_MS = 60 * MINUTE_MS;
/** Reveal encodes a video « in a few minutes » once it is in the vault, and does not say when it is done. */
export const VIDEO_ENCODING_MS = 10 * MINUTE_MS;
/** The ceiling's window. */
export const DAY_MS = 24 * 60 * MINUTE_MS;

/** Where a part Impera took stands. */
export interface Sending {
  readonly step: ReleaseSendingStep;
  readonly ref: string | null;
  readonly at: Date;
  readonly since: Date;
}

/** Nothing opened by default. */
export const NOTHING_PUBLISHED: ReleasePublishing = {
  story: false,
  post: false,
  massDm: false,
  perDay: null,
};

export function gestureOpen(publishing: ReleasePublishing, kind: ReleasePartKind): boolean {
  if (publishing.perDay === null) return false;
  switch (kind) {
    case 'story':
      return publishing.story;
    case 'post':
      return publishing.post;
    case 'mass_dm':
      return publishing.massDm;
  }
}

/** The Mass DM waits for the post it announces to be there: alone, it would announce nothing. */
export function mayBeSent(
  audience: ReleaseAudience,
  parts: readonly PartStanding[],
  part: PartStanding,
  now: Date,
): boolean {
  if (part.state !== 'approved' || part.at <= now) return false;
  if (part.kind !== 'mass_dm' || audience !== 'fans') return true;
  const post = parts.find((one) => one.kind === 'post');
  return post === undefined || post.state === 'scheduled' || post.state === 'online';
}

/** Something of it may be in Reveal: a refusal surely left nothing there. */
export const mayBeThere = (
  sending: Pick<Sending, 'step' | 'ref'>,
  reason: ReleaseSendingFailure | null,
): boolean =>
  sending.step === 'failed'
    ? sending.ref !== null || reason === 'unconfirmed'
    : sending.step !== 'waiting' && sending.step !== 'removed';

/** Reveal is being asked: nobody rewrites it, nor programs it by hand, meanwhile. */
export const isBeingProgrammed = (sending: Pick<Sending, 'step' | 'since'>, now: Date): boolean =>
  (sending.step === 'programming' || sending.step === 'accepted') &&
  now.getTime() - sending.since.getTime() < HELD_MS;

export const isGivenBack = (at: Date, now: Date): boolean => at.getTime() - now.getTime() < HAND_BACK_MS;

export const isMissing = (at: Date, now: Date): boolean => now.getTime() - at.getTime() >= SEEN_WITHIN_MS;

/** Taken back, or set aside: what Impera put in Reveal has to go. */
export const isLeaving = (part: Pick<PartStanding, 'state'>): boolean =>
  part.state === 'removal_due' || part.state === 'removed' || part.state === 'set_aside';
