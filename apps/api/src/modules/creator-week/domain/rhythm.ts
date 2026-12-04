import { CreatorRhythmSchema, type CreatorRhythm } from '@impera/contracts';

/**
 * Keys a rhythm entered before a later change still holds, read and dropped (audit du 03/12): the gifts per session
 * gave way to the coffre's reserve, the one count of her gifts.
 */
const RETIRED_KEYS: ReadonlySet<string> = new Set(['giftsPerSession']);

/**
 * Her rhythm as stored: its retired keys dropped, the rest checked strictly. Anything else that no longer reads is
 * refused loudly: a rhythm is never guessed.
 */
export function rhythmOfStored(stored: unknown): CreatorRhythm {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored))
    return CreatorRhythmSchema.parse(stored);
  return CreatorRhythmSchema.parse(
    Object.fromEntries(Object.entries(stored).filter(([key]) => !RETIRED_KEYS.has(key))),
  );
}
