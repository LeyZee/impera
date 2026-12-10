import { ConversationIdSchema, CreatorIdSchema, FanIdSchema } from '@impera/contracts';

import type { FansModule } from '../../fans';
import { ageSignsIn, unsettledAgeReading, type AgeReading, type ScannedMessage } from '../domain/age-scan';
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
  | 'suspectMinor'
>;

export interface AgeWatchAdapter {
  signsIn(creatorId: string, fanId: string, messages: readonly ScannedMessage[]): Promise<AgeReading | null>;
  dispute(
    creatorId: string,
    fanId: string,
    reading: AgeReading,
    conversationId: string,
    correlationId: string,
    now: Date,
  ): Promise<void>;
}

/**
 * The safety net over his stored messages (`conversation.check_age`), in code and at no cost. Once his age is in doubt
 * only a strong suspicion is still looked for (ADR 0178 § 1: a doubt may become one); once strong, or « Bloquer et
 * signaler » decided, nothing is read: a human decides. What a person's confirmation settled is left out; the policy's
 * own confirmation (his adult statement) settles nothing said before it. `dispute` sets what the agent's own turn sets
 * on the same sign, with the message that raised it.
 */
export function createAgeWatch(fans: AgeWatchFans): AgeWatchAdapter {
  const limits = createFanLimits(fans);
  return {
    async signsIn(creatorId, fanId, messages) {
      const creator = CreatorIdSchema.parse(creatorId);
      const fan = FanIdSchema.parse(fanId);
      const flags = await fans.flags(creator, fan);
      if (flags.minorReport !== undefined || flags.ageDisputed?.strong === true) return null;
      const kept = await fans.language(creator, fan);
      const seen = ageSignsIn(messages, kept?.value ?? null);
      if (seen.length === 0) return null;
      // Read only when a sign stands and his age is confirmed: who confirmed it decides what is settled.
      const byHuman =
        flags.ageConfirmedAt === undefined ? null : await fans.ageConfirmedByHumanAt(creator, fan);
      const reading = unsettledAgeReading(seen, byHuman);
      // In doubt already: only a strong suspicion changes something, and rings.
      // A weak signal only (Charles 10/12/2026): a sign read in his history makes it a real doubt.
      if (flags.ageDisputed !== undefined && flags.ageDisputed.weak !== true && reading?.strong !== true)
        return null;
      return reading;
    },
    async dispute(creatorId, fanId, reading, conversationId, correlationId, now) {
      await limits.protect(creatorId, fanId, protectionFor(reading.signs), correlationId, now, {
        strong: reading.strong,
        alert: {
          reason: reading.strong
            ? 'said_minor'
            : reading.signs.includes('minor_suspected')
              ? 'age_sign'
              : 'minor_fantasy',
          conversationId: ConversationIdSchema.parse(conversationId),
          at: reading.at.toISOString(),
          ...(reading.readLate && { readLate: true }),
        },
      });
    },
  };
}
