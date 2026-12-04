import type { CreatorId, FanTier, FanWishesBoard, FanWishesSetting } from '@impera/contracts';

import { wishBoard, type WishReading, type WishScript } from '../domain/fan-wishes';

/** One paying fan as the composition root reads him: his money, his card's envies, the scripts that ran with him. */
interface WishFanSource {
  readonly tier: FanTier | null;
  readonly spentMinor: number;
  readonly notedAt: Date;
  readonly outfits: readonly string[];
  readonly desires: readonly string[];
  readonly played: readonly string[];
}

/** What the board reads of one creator, gathered by the composition root from the modules that own it. */
export interface WishSources<S extends WishScript> {
  readonly setting: FanWishesSetting;
  readonly fans: readonly WishFanSource[];
  /** Her playable scripts, every account. */
  readonly scripts: readonly S[];
  readonly refuses: (item: string) => boolean;
  readonly reading: WishReading<S>;
}

/**
 * « Envies des fans » for her owner or an active manager of her list (Charles, 04/12/2026): `null` when she does not
 * exist or the reader may not read her fans. Read only, nothing is written, no model is called.
 */
export async function fanWishesBoard<S extends WishScript>(
  sourcesOf: () => Promise<WishSources<S> | null>,
  creatorId: CreatorId,
  now: Date,
): Promise<FanWishesBoard | null> {
  const sources = await sourcesOf();
  if (sources === null) return null;
  const board = wishBoard({
    setting: sources.setting,
    fans: sources.fans.map((fan) => ({ ...fan, received: new Set(fan.played) })),
    scripts: sources.scripts,
    refuses: sources.refuses,
    reading: sources.reading,
    now,
  });
  return {
    creatorId,
    setting: sources.setting,
    ...board,
    wishes: [...board.wishes],
    ideas: [...board.ideas],
    refused: [...board.refused],
  };
}
