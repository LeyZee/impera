import type { HerArrival } from '@impera/contracts';

import type { HerTexts } from '../domain/ports';
import { slotState } from '../domain/trial';

const WELCOMES = ['welcome_1', 'welcome_2', 'welcome_3'] as const;

/** Her welcome's messages as she rereads them: the version about to be pasted before the one in place, never one taken out. */
export function herView({ versions, read }: HerTexts): HerArrival {
  return {
    messages: WELCOMES.flatMap((slot) => {
      const { inPlace, toPaste } = slotState(versions, slot);
      const one = toPaste ?? inPlace;
      const text = one?.texts[0];
      if (one === null || text === undefined) return [];
      const { id, media, mediaSeconds, delaySeconds } = one;
      return [{ id, slot, text, media, mediaSeconds, delaySeconds, read: read.has(id) }];
    }),
  };
}
