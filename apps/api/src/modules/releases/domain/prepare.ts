import {
  nudityIn,
  type EngagementMechanic,
  type ReleaseSettings,
  type ReleaseTexts,
} from '@impera/contracts';

import { captionViolations, foldCaption } from '../../content-drops/pure';
import { addDays, calendarDayIn, isoWeekday, wallClockToInstant } from '../../scheduling/pure';

/*
 * What a session of hers becomes (ADR 0205 § 7), pure: which media go where, on which day, and which texts may be read
 * by the agency. The model only writes; everything else is decided here.
 */

/** A photo or a video of a session, as its validated description tells it. */
export interface SessionMedia {
  readonly fileId: string;
  readonly kind: 'image' | 'video';
  readonly intensity: string | null;
  readonly description: string;
}

export interface ChosenMedia {
  /** The media anyone sees; null: no story. */
  readonly story: SessionMedia | null;
  /** The photo that announces the post to her fans; null: no Mass DM. */
  readonly massDm: SessionMedia | null;
}

/** Nudity is for what is sold alone: a session that shows some is not prepared. */
const TOO_EXPLICIT: ReadonlySet<string | null> = new Set(['explicit', 'hardcore']);

/**
 * The media of the story and of the Mass DM, the post taking the whole session; `null` when the session may not go out
 * by itself. The softest goes in public, and the Mass DM shows another one when there is one.
 */
export function chooseMedia(media: readonly SessionMedia[]): ChosenMedia | null {
  if (media.length === 0 || media.some((one) => TOO_EXPLICIT.has(one.intensity))) return null;
  const mild = [
    ...media.filter((one) => one.intensity === 'soft'),
    ...media.filter((one) => one.intensity === 'suggestive'),
  ];
  const story = mild[0] ?? null;
  const photos = mild.filter((one) => one.kind === 'image');
  return { story, massDm: photos.find((one) => one !== story) ?? photos[0] ?? null };
}

export interface ReleaseSlot {
  readonly day: string;
  readonly story: Date;
  readonly post: Date;
  readonly massDm: Date;
}

/** A week ahead at most: further, the session waits. */
const DAYS_AHEAD = 7;

/** The next day chosen by the owner without a release yet, from tomorrow on her calendar; `null` when all are taken. */
export function nextSlot(
  settings: ReleaseSettings,
  taken: ReadonlySet<string>,
  timeZone: string,
  now: Date,
): ReleaseSlot | null {
  const today = calendarDayIn(now, timeZone);
  for (let ahead = 1; ahead <= DAYS_AHEAD; ahead += 1) {
    const day = addDays(today, ahead);
    if (!settings.days.includes(isoWeekday(day)) || taken.has(day)) continue;
    const at = (minute: number): Date => wallClockToInstant(day, minute, timeZone);
    return {
      day,
      story: at(settings.storyMinute),
      post: at(settings.postMinute),
      massDm: at(settings.massDmMinute),
    };
  }
  return null;
}

/** A session is asked of the model twice at most, hours apart: one it cannot write never costs without end. */
const MAX_TRIES = 2;
const RETRY_AFTER_MS = 6 * 60 * 60_000;

export interface Attempts {
  readonly tries: number;
  readonly triedAt: Date;
}

export const isGivenUp = (attempts: Attempts | undefined): boolean => (attempts?.tries ?? 0) >= MAX_TRIES;

export function mayTry(attempts: Attempts | undefined, now: Date): boolean {
  if (attempts === undefined || attempts.tries === 0) return true;
  return !isGivenUp(attempts) && now.getTime() - attempts.triedAt.getTime() >= RETRY_AFTER_MS;
}

/** What marks a session given up at once: nothing the model writes would make it fit. */
export const GIVEN_UP = MAX_TRIES;

/** What the code asked of the model for one release. */
export interface TextsAsked {
  readonly storyMechanic: EngagementMechanic | null;
  readonly postMechanic: EngagementMechanic;
  readonly massDm: boolean;
  /** Her last releases' texts: never twice the same. */
  readonly previous: readonly string[];
  readonly maxLength: number;
  /** The blocking codes of her voice's own guards on a text. */
  readonly voice: (text: string) => readonly string[];
}

/** A Mass DM speaks to one person: said to a group, it reads as the mailing it is. */
const TO_A_GROUP =
  /(?<!\brendez )\bvous\b|\b(?:votre|vos|a tous|a toutes|vous tous|tout le monde|les gars|mes (?:abonnes|fans|cheris|amours|coquins))\b/u;
/** Everybody receives it: said to be for him alone, it would be a lie. */
const FOR_HIM_ALONE =
  /\b(?:que pour toi|juste pour toi|seulement pour toi|uniquement pour toi|pour toi seul|en exclusivite|tu es le seul|personne d autre que toi)\b/u;

/** Why the texts may not be read as they are, by the names of the rules, each once; empty when they may. */
export function textRefusals(texts: ReleaseTexts, asked: TextsAsked): string[] {
  const refused = new Set<string>();
  const before = [...asked.previous];
  const check = (text: string, mechanic: EngagementMechanic): void => {
    const violations = captionViolations(text, {
      // The strictest output for the three: none of them ever says nudity.
      output: 'story',
      mechanic,
      maxLength: asked.maxLength,
      previous: before,
      chatGuardCodes: [],
    });
    for (const { code } of violations) refused.add(code);
    for (const code of asked.voice(text)) refused.add(code);
    before.push(text);
  };
  if (asked.storyMechanic !== null) {
    if (texts.story === null) refused.add('story_missing');
    else check(texts.story, asked.storyMechanic);
  }
  check(texts.post, asked.postMechanic);
  if (asked.massDm) {
    if (texts.massDm === null) refused.add('mass_dm_missing');
    else {
      // It ends with a question of its own: the rule of a choice, without its hook.
      check(texts.massDm, 'choice');
      const folded = foldCaption(texts.massDm);
      if (TO_A_GROUP.test(folded)) refused.add('mass_dm_to_a_group');
      if (FOR_HIM_ALONE.test(folded)) refused.add('mass_dm_for_him_alone');
    }
  }
  // The agency reads these two, and Lyah may say the second.
  for (const text of [texts.title, texts.context]) {
    if (nudityIn(text) !== null) refused.add('caption_nudity');
    for (const code of asked.voice(text)) refused.add(code);
  }
  return [...refused];
}
