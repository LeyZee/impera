import type { HerArrival } from '@impera/contracts';

import type { HerTexts } from '../domain/ports';
import { slotState, type TextVersion } from '../domain/trial';

const WELCOMES = ['welcome_1', 'welcome_2', 'welcome_3'] as const;

/** The versions that say the same with the same media, up to `one`: said pasted, a text she reread stays reread. */
function sameWords(versions: readonly TextVersion[], one: TextVersion): readonly TextVersion[] {
  const slot = versions.filter((version) => version.slot === one.slot);
  const upTo = slot.slice(0, slot.indexOf(one) + 1);
  const other = upTo.findLastIndex(
    (version) => version.texts[0] !== one.texts[0] || version.media !== one.media,
  );
  return upTo.slice(other + 1);
}

/** Her welcome's messages as she rereads them: the version about to be pasted before the one in place, never one taken out. */
export function herView({ versions, read }: HerTexts): HerArrival {
  return {
    messages: WELCOMES.flatMap((slot) => {
      const { inPlace, toPaste } = slotState(versions, slot);
      const one = toPaste ?? inPlace;
      const text = one?.texts[0];
      if (one === null || text === undefined) return [];
      const { id, media, mediaSeconds, delaySeconds } = one;
      const same = sameWords(versions, one);
      return [
        {
          id,
          slot,
          text,
          media,
          mediaSeconds,
          delaySeconds,
          read: same.some((version) => read.has(version.id)),
          inPlace: one.pasted,
          since: (one.pasted ? one : (same.find((version) => !version.pasted) ?? one)).at.toISOString(),
        },
      ];
    }),
  };
}
