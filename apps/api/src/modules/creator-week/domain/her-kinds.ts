import {
  CONTENT_PLATFORMS,
  platformOf,
  type ContentPlatform,
  type CreatorRhythm,
  type HerKind,
  type ShootSource,
  type WeekNeed,
} from '@impera/contracts';

import { needMinutesOf } from './plan';

/**
 * The medium of her to-do each line of her week is (onglet « Tournage »): its outputs, chosen by the owner, say what
 * else it serves. The Mass DM comes back from her session and an idea is its own thing: no medium of their own.
 */
const SOURCE_OF: Readonly<Record<WeekNeed, ShootSource | null>> = {
  script: 'script',
  feed_shoot: 'boudoir_session',
  feed_video: 'feed_video',
  mass_dm: null,
  idea: null,
  // Her story rides on the video of the day.
  reveal_story: 'feed_video',
  instagram_post: 'posed_photos',
  instagram_reel: 'reel',
  instagram_story: 'daily_life',
};

/** The networks a medium goes out on, as the owner chose its outputs, in the screen's order; none chosen, none. */
function servesOf(rhythm: CreatorRhythm, need: WeekNeed): ContentPlatform[] {
  const source = SOURCE_OF[need];
  if (source === null) return [];
  const platforms = new Set((rhythm.outputs?.[source] ?? []).map((output) => platformOf(output.format)));
  return CONTENT_PLATFORMS.filter((platform) => platforms.has(platform));
}

/**
 * Each kind of line of her week as she reads it (maquette « vue de Léa », 03/12, validée par Charles): about how long
 * one of it takes, and what else it serves, both from her rhythm. Without a rhythm, nothing: a time or a network is
 * never guessed.
 */
export function herKinds(
  rhythm: CreatorRhythm | null,
  needs: Iterable<WeekNeed>,
): Partial<Record<WeekNeed, HerKind>> {
  if (rhythm === null) return {};
  const minutes = needMinutesOf(rhythm);
  const kinds: Partial<Record<WeekNeed, HerKind>> = {};
  for (const need of needs) kinds[need] = { minutesEach: minutes[need], serves: servesOf(rhythm, need) };
  return kinds;
}
