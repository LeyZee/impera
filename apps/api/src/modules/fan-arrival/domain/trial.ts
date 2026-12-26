import type { ArrivalMedia, ArrivalRate, ArrivalSlot, ArrivalVerdict } from '@impera/contracts';

import { addDays, calendarDayIn } from '../../scheduling/pure';

import { COMPARED_DAYS, REPLY_HOURS, type Days } from './rate';

/** One version of a text, as kept: never changed, the next one replaces it. */
export interface TextVersion {
  readonly id: string;
  readonly slot: ArrivalSlot;
  readonly texts: readonly string[];
  readonly media: ArrivalMedia;
  readonly mediaSeconds: number | null;
  /** The media of her vault; none beside a `media`, nobody chose it here. */
  readonly mediaRefs: readonly string[];
  readonly delaySeconds: number | null;
  readonly pasted: boolean;
  readonly at: Date;
}

const WELCOMES: readonly ArrivalSlot[] = ['welcome_1', 'welcome_2', 'welcome_3'];

/** Another media of her vault is a change; learning which one it already was is none. */
const sameMedia = (a: TextVersion, b: TextVersion): boolean => {
  if (a.media !== b.media) return false;
  if (a.mediaRefs.length === 0 || b.mediaRefs.length === 0) return true;
  return a.mediaRefs.join('\n') === b.mediaRefs.join('\n');
};

const sameContent = (a: TextVersion, b: TextVersion): boolean =>
  sameMedia(a, b) &&
  (a.mediaSeconds === b.mediaSeconds || a.mediaRefs.length !== b.mediaRefs.length) &&
  a.delaySeconds === b.delaySeconds &&
  a.texts.length === b.texts.length &&
  a.texts.every((text, index) => text === b.texts[index]);

/** The version in place in a slot just before `before` (now by default), and the one written since, not pasted yet. */
export function slotState(
  versions: readonly TextVersion[],
  slot: ArrivalSlot,
  before?: Date,
): { readonly inPlace: TextVersion | null; readonly toPaste: TextVersion | null } {
  let inPlace: TextVersion | null = null;
  let toPaste: TextVersion | null = null;
  for (const one of versions) {
    if (one.slot !== slot || (before !== undefined && one.at.getTime() >= before.getTime())) continue;
    if (one.pasted) {
      inPlace = one;
      toPaste = null;
    } else toPaste = one;
  }
  return { inPlace, toPaste };
}

/**
 * Each paste that changed what a new subscriber receives, the oldest first (`versions` are in that order). The first
 * time a text is told is only learning what was there already, but for a second or third welcome message: adding one is
 * a change, unless the first message is learned at the same instant, the whole chain read at the platform (ADR 0214).
 */
export function changesOf(versions: readonly TextVersion[]): readonly TextVersion[] {
  return versions.filter((one) => {
    if (!one.pasted) return false;
    const { inPlace } = slotState(versions, one.slot, one.at);
    if (inPlace !== null) return !sameContent(inPlace, one);
    if (one.slot !== 'welcome_2' && one.slot !== 'welcome_3') return false;
    const learned = versions.some(
      (first) =>
        first.slot === 'welcome_1' &&
        first.pasted &&
        first.at.getTime() === one.at.getTime() &&
        slotState(versions, 'welcome_1', first.at).inPlace === null,
    );
    return one.texts.length > 0 && !learned;
  });
}

/** The media of her welcome's messages in place just before `before`, in order. */
export function welcomeMedia(versions: readonly TextVersion[], before?: Date): ArrivalMedia[] {
  return WELCOMES.flatMap((slot) => {
    const { inPlace } = slotState(versions, slot, before);
    return inPlace === null || inPlace.texts.length === 0 ? [] : [inPlace.media];
  });
}

export interface TrialPlan {
  readonly change: TextVersion;
  /** `null`, no whole day before it. */
  readonly before: Days | null;
  readonly after: Days;
  readonly answerOn: string;
}

/**
 * The trial the last change opened. The day of the paste itself mixes both, so it counts on neither side. Before: the
 * two weeks up to it, no further back than the change before it or `firstDay`, the first whole day Impera read.
 */
export function trialOf(
  versions: readonly TextVersion[],
  firstDay: string,
  timeZone: string,
): TrialPlan | null {
  const changes = changesOf(versions);
  const change = changes.at(-1);
  if (change === undefined) return null;
  // Her welcome stopped: there is nothing to try until it is put back.
  if (WELCOMES.includes(change.slot) && change.texts.length === 0 && welcomeMedia(versions).length === 0)
    return null;
  const day = calendarDayIn(change.at, timeZone);
  const previous = changes
    .map((one) => calendarDayIn(one.at, timeZone))
    .filter((one) => one < day)
    .at(-1);
  const bounds = [addDays(day, -COMPARED_DAYS), firstDay];
  if (previous !== undefined) bounds.push(addDays(previous, 1));
  const from = bounds.reduce((latest, one) => (one > latest ? one : latest));
  const to = addDays(day, -1);
  const last = addDays(day, COMPARED_DAYS);
  return {
    change,
    before: from <= to ? { from, to } : null,
    after: { from: addDays(day, 1), to: last },
    answerOn: addDays(last, REPLY_HOURS / 24 + 1),
  };
}

/** Past it, chance alone explains the gap less than one time in twenty: the usual bound of a test of two shares. */
const CLEAR_GAP_Z = 1.96;

/** Whether the share who wrote moved more than chance explains. It never says why: other things change with the days. */
export function verdictOf(before: ArrivalRate, after: ArrivalRate): ArrivalVerdict {
  if (before.arrived === 0 || after.arrived === 0) return 'unclear';
  const pooled = (before.wrote + after.wrote) / (before.arrived + after.arrived);
  const spread = Math.sqrt(pooled * (1 - pooled) * (1 / before.arrived + 1 / after.arrived));
  if (spread === 0) return 'unclear';
  const z = (after.wrote / after.arrived - before.wrote / before.arrived) / spread;
  if (Math.abs(z) < CLEAR_GAP_Z) return 'unclear';
  return z > 0 ? 'better' : 'worse';
}
