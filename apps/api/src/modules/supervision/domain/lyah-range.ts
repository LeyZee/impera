import {
  LyahRangeSchema,
  type CreatorId,
  type LyahRange,
  type LyahRangeCreator,
  type UserId,
} from '@impera/contracts';

import { usdToEurMinor, type UsdRate } from './fan-ranking';

/** One side's facts as the base gives them, in their currency. */
export interface LyahRangeSideFacts {
  readonly conversations: number;
  readonly sales: number;
  readonly salesEurMinor: number;
  readonly salesUsdMinor: number;
}

/** One creator's facts over the range, read in her tenant. */
export interface LyahRangeFacts {
  readonly ai: LyahRangeSideFacts;
  readonly human: LyahRangeSideFacts;
  readonly aiCostMicroUsd: number;
}

export interface LyahRangeReader {
  /** `undefined` for anyone but the owner (ADR 0194 § 1, Sécurité). */
  read(input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    readonly from: Date;
    readonly to: Date;
  }): Promise<LyahRangeFacts | undefined>;
}

const toEur = (eurMinor: number, usdMinor: number, rate: UsdRate | null): number =>
  eurMinor + (rate === null || usdMinor === 0 ? 0 : usdToEurMinor(usdMinor, rate.rateMicros));

/**
 * Lyah face à l'équipe over a named range (ADR 0194 § 2, item 6): each side's fans, sales and euros, and her AI's cost
 * at the budget's rate (millionths of a dollar to euro cents, as Lyah › Aperçu counts it).
 */
export function lyahRange(input: {
  readonly from: Date;
  readonly to: Date;
  readonly creators: readonly (LyahRangeFacts & { readonly creatorId: CreatorId })[];
  readonly usdRate: UsdRate | null;
  readonly usdPerEur: number;
}): LyahRange {
  const side = (facts: LyahRangeSideFacts) => ({
    conversations: facts.conversations,
    sales: facts.sales,
    salesEurMinor: toEur(facts.salesEurMinor, facts.salesUsdMinor, input.usdRate),
  });
  const creators: LyahRangeCreator[] = input.creators.map((facts) => ({
    creatorId: facts.creatorId,
    ai: side(facts.ai),
    human: side(facts.human),
    aiCostEurMinor: Math.round(facts.aiCostMicroUsd / 10_000 / input.usdPerEur),
  }));
  return LyahRangeSchema.parse({
    from: input.from.toISOString(),
    to: input.to.toISOString(),
    creators,
    dollarsUnconverted:
      input.usdRate === null &&
      input.creators.some((facts) => facts.ai.salesUsdMinor > 0 || facts.human.salesUsdMinor > 0),
  });
}
