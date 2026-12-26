import {
  ARRIVAL_NEXT_DELAY_SECONDS_MIN,
  WelcomeSlotSchema,
  type ArrivalMedia,
  type WelcomeGesture,
  type WelcomeProblem,
  type WelcomeSlot,
  type WelcomeStep,
} from '@impera/contracts';

import { slotState, type TextVersion } from './trial';

/*
 * Her welcome's chain put in the platform from Impera (ADR 0214): the chain written here against the one read there, and
 * what a gesture leaves behind once it is read again in place. Pure. The platform is always right about what is sent.
 */

const SLOTS = WelcomeSlotSchema.options;

/** The chain as the platform gives it: its messages have an order, no slot. */
export interface ReadStep {
  readonly text: string;
  readonly mediaRefs: readonly string[];
  readonly delaySeconds: number;
}

/** What the synchronised vault knows of a media. */
export interface VaultMediaFacts {
  readonly kind: Exclude<ArrivalMedia, 'none'>;
  readonly seconds: number | null;
  readonly gone: boolean;
  /** Sold, priced or in a script. */
  readonly forSale: boolean;
}
export type VaultFacts = ReadonlyMap<string, VaultMediaFacts>;

/** A chain asked of the platform, and how it ended; `null` while nobody knows. */
export interface WelcomeWrite {
  readonly id: string;
  readonly platformAccountId: string;
  readonly gesture: Exclude<WelcomeGesture, 'keep'>;
  readonly before: readonly WelcomeStep[];
  readonly steps: readonly WelcomeStep[];
  readonly askedAt: Date;
  readonly outcome: 'done' | 'text_refused' | 'refused' | 'not_done' | null;
  readonly settledAt: Date | null;
}

/** Past it, a request without an answer is over: the platform's own chain says it was not done. */
export const WRITE_OVER_MS = 60_000;

const words = (text: string): string => text.normalize('NFC').replaceAll('\r\n', '\n').trim();
const sameRefs = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((ref, index) => ref === b[index]);
const refsOf = (step: WelcomeStep): readonly string[] => step.media?.refs ?? [];

const sameStep = (a: WelcomeStep, b: WelcomeStep): boolean =>
  words(a.text) === words(b.text) &&
  a.delaySeconds === b.delaySeconds &&
  (a.media === null) === (b.media === null) &&
  sameRefs(refsOf(a), refsOf(b));

/** The same messages in the same order, wherever they stand here. */
export const sameChain = (a: readonly WelcomeStep[], b: readonly WelcomeStep[]): boolean =>
  a.length === b.length &&
  a.every((step, index) => {
    const other = b[index];
    return other !== undefined && sameStep(step, other);
  });

/** What the platform reads is what was asked of it. */
export const isInPlace = (asked: readonly WelcomeStep[], read: readonly ReadStep[]): boolean =>
  asked.length === read.length &&
  asked.every((step, index) => {
    const there = read[index];
    return (
      there !== undefined &&
      words(step.text) === words(there.text) &&
      step.delaySeconds === there.delaySeconds &&
      sameRefs(refsOf(step), there.mediaRefs)
    );
  });

function stepOf(version: TextVersion | null): WelcomeStep | null {
  const text = version?.texts[0];
  const slot = WelcomeSlotSchema.safeParse(version?.slot);
  if (version === null || text === undefined || !slot.success) return null;
  return {
    slot: slot.data,
    text,
    delaySeconds: version.delaySeconds,
    media:
      version.media === 'none'
        ? null
        : { refs: [...version.mediaRefs], kind: version.media, seconds: version.mediaSeconds },
  };
}

const seenStep = (slot: WelcomeSlot, step: ReadStep, vault: VaultFacts): WelcomeStep => {
  const known = vault.get(step.mediaRefs[0] ?? '');
  return {
    slot,
    text: step.text,
    delaySeconds: step.delaySeconds,
    media:
      step.mediaRefs.length === 0
        ? null
        : { refs: [...step.mediaRefs], kind: known?.kind ?? null, seconds: known?.seconds ?? null },
  };
};

/** Told by hand, a message may lack its delay or which media it is: what is missing contradicts nothing. */
const agrees = (told: WelcomeStep, seen: WelcomeStep): boolean => {
  if (words(told.text) !== words(seen.text)) return false;
  if (told.delaySeconds !== null && told.delaySeconds !== seen.delaySeconds) return false;
  if (told.media === null || seen.media === null) return told.media === seen.media;
  if (told.media.refs.length > 0) return sameRefs(told.media.refs, seen.media.refs);
  return told.media.kind === null || seen.media.kind === null || told.media.kind === seen.media.kind;
};

/**
 * The slots the platform's messages stand in here. Those whose words are known keep their slot, so that a message taken
 * out there shows as such; otherwise they follow their order.
 */
function placed(
  read: readonly ReadStep[],
  told: readonly WelcomeStep[],
  vault: VaultFacts,
): readonly WelcomeStep[] {
  const kept: WelcomeStep[] = [];
  let from = 0;
  for (const step of read) {
    const at = told.findIndex((one, index) => index >= from && words(one.text) === words(step.text));
    const slot = told[at]?.slot;
    if (slot === undefined)
      return read.flatMap((one, index) => {
        const next = SLOTS[index];
        return next === undefined ? [] : [seenStep(next, one, vault)];
      });
    kept.push(seenStep(slot, step, vault));
    from = at + 1;
  }
  return kept;
}

export interface WelcomeChains {
  /** What the platform sends; `null`, never read. */
  readonly current: readonly WelcomeStep[] | null;
  /** What Impera holds in place there. */
  readonly told: readonly WelcomeStep[];
  /** What would be put in place now. */
  readonly next: readonly WelcomeStep[];
  readonly changedThere: boolean;
}

/** The three chains, from her versions and the last reading. */
export function chainsOf(
  versions: readonly TextVersion[],
  read: readonly ReadStep[] | null,
  vault: VaultFacts,
): WelcomeChains {
  const states = SLOTS.map((slot) => slotState(versions, slot));
  const said = states.flatMap(({ inPlace }) => stepOf(inPlace) ?? []);
  const current = read === null ? null : placed(read, said, vault);
  const same =
    current !== null &&
    said.length === current.length &&
    said.every((step, index) => {
      const there = current[index];
      return there !== undefined && agrees(step, there);
    });
  // In agreement, the platform's reading completes what was told by hand.
  const told = same ? current : said;
  const next = SLOTS.flatMap((slot, index) => {
    const draft = states[index]?.toPaste ?? null;
    const step = draft === null ? told.find((one) => one.slot === slot) : stepOf(draft);
    return step ?? [];
  });
  return { current, told, next, changedThere: current !== null && !same };
}

/** Why these messages could not leave as they are; one the platform sends already has nothing to answer for. */
export function problemsOf(
  steps: readonly WelcomeStep[],
  current: readonly WelcomeStep[],
  vault: VaultFacts,
): readonly WelcomeProblem[] {
  return steps.flatMap((step, index): WelcomeProblem[] => {
    const { slot, media, delaySeconds } = step;
    if (delaySeconds === null) return [{ slot, reason: 'delay_missing' }];
    if (index > 0 && delaySeconds < ARRIVAL_NEXT_DELAY_SECONDS_MIN)
      return [{ slot, reason: 'delay_too_short' }];
    if (media === null) return [];
    if (media.refs.length === 0) return [{ slot, reason: 'media_missing' }];
    const sent = new Set(current.flatMap(refsOf));
    const known = media.refs.filter((ref) => !sent.has(ref)).map((ref) => vault.get(ref));
    if (known.some((one) => one === undefined || one.gone)) return [{ slot, reason: 'media_gone' }];
    return known.some((one) => one?.forSale === true) ? [{ slot, reason: 'media_for_sale' }] : [];
  });
}

/** The chain in place before the last one put from here, unless it is the one sent now. */
export function chainBefore(
  writes: readonly WelcomeWrite[],
  current: readonly WelcomeStep[] | null,
): { readonly steps: readonly WelcomeStep[]; readonly from: Date | null; readonly to: Date } | null {
  const done = writes.filter((one) => one.outcome === 'done');
  const last = done.at(-1);
  if (last === undefined || last.settledAt === null || last.before.length === 0) return null;
  if (current !== null && sameChain(last.before, current)) return null;
  const earlier = done.at(-2);
  return {
    steps: last.before,
    from: earlier !== undefined && sameChain(earlier.steps, last.before) ? earlier.settledAt : null,
    to: last.settledAt,
  };
}

/** A version to add, `after` the instant of the others: a draft kept is written after what is in place. */
export interface VersionToAdd {
  readonly slot: WelcomeSlot;
  readonly step: WelcomeStep | null;
  readonly pasted: boolean;
}

const sameOrNone = (a: WelcomeStep | null, b: WelcomeStep | null): boolean =>
  a === null || b === null ? a === b : sameStep(a, b);

/**
 * What her versions become once `steps` are in place there. Putting takes the drafts it wrote; going back or stopping
 * keeps every text that leaves as a draft, so nothing she wrote is lost.
 */
export function versionsOnceInPlace(
  versions: readonly TextVersion[],
  gesture: WelcomeGesture,
  steps: readonly WelcomeStep[],
): readonly VersionToAdd[] {
  const inPlaceNow: VersionToAdd[] = [];
  const drafts: VersionToAdd[] = [];
  for (const slot of SLOTS) {
    const { inPlace, toPaste } = slotState(versions, slot);
    const target = steps.find((one) => one.slot === slot) ?? null;
    const was = stepOf(inPlace);
    const draft = stepOf(toPaste);
    const moved = !sameOrNone(was, target);
    const consumed = gesture === 'put' && toPaste !== null && sameOrNone(draft, target);
    if (moved || consumed) inPlaceNow.push({ slot, step: target, pasted: true });
    if (!moved) continue;
    // Written since the gesture, or left behind by it.
    const kept = toPaste !== null && !sameOrNone(draft, target) ? draft : null;
    const leaves = was !== null && (target === null || !agrees(was, target));
    const left = (gesture === 'before' || gesture === 'cut') && leaves ? (kept ?? was) : kept;
    if (left !== null) drafts.push({ slot, step: left, pasted: false });
  }
  return [...inPlaceNow, ...drafts];
}

/** Whether Impera ever said what her welcome holds: until then, the platform's chain is learned as it is. */
export const isUntold = (versions: readonly TextVersion[]): boolean =>
  !versions.some((one) => one.pasted && WelcomeSlotSchema.safeParse(one.slot).success);
