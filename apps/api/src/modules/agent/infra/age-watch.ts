import { CreatorIdSchema, FanIdSchema } from '@impera/contracts';

import type { FansModule } from '../../fans';
import { ageSignsIn, unsettledAgeSigns, type ScannedMessage } from '../domain/age-scan';
import { protectionFor } from '../domain/hold';

import { createFanLimits } from './fan-limits';

/** What the age watch needs of the `fans` module: his limits, who confirmed his age, and the policy's protection. */
export type AgeWatchFans = Pick<
  FansModule,
  | 'flags'
  | 'setFlag'
  | 'setFlagIfUnset'
  | 'clearFlag'
  | 'confirmDeclaredAge'
  | 'language'
  | 'keepDetectedLanguage'
  | 'ageConfirmedByHumanAt'
>;

export interface AgeWatchAdapter {
  signsIn(creatorId: string, fanId: string, messages: readonly ScannedMessage[]): Promise<readonly string[]>;
  dispute(
    creatorId: string,
    fanId: string,
    signs: readonly string[],
    correlationId: string,
    now: Date,
  ): Promise<void>;
}

/**
 * The safety net over his stored messages (`conversation.check_age`), in code and at no cost. Nothing is read once his
 * age is in doubt: a human decides. What a person's confirmation settled is left out; the policy's own confirmation
 * (his adult statement) settles nothing said before it. `dispute` sets what the agent's own turn sets on the same sign.
 */
export function createAgeWatch(fans: AgeWatchFans): AgeWatchAdapter {
  const limits = createFanLimits(fans);
  return {
    async signsIn(creatorId, fanId, messages) {
      const creator = CreatorIdSchema.parse(creatorId);
      const fan = FanIdSchema.parse(fanId);
      const flags = await fans.flags(creator, fan);
      if (flags.ageDisputed !== undefined) return [];
      const kept = await fans.language(creator, fan);
      const seen = ageSignsIn(messages, kept?.value ?? null);
      if (seen.length === 0) return [];
      // Read only when a sign stands and his age is confirmed: who confirmed it decides what is settled.
      const byHuman =
        flags.ageConfirmedAt === undefined ? null : await fans.ageConfirmedByHumanAt(creator, fan);
      return unsettledAgeSigns(seen, byHuman);
    },
    async dispute(creatorId, fanId, signs, correlationId, now) {
      await limits.protect(creatorId, fanId, protectionFor(signs), correlationId, now);
    },
  };
}
