import {
  CreatorIdSchema,
  FanIdSchema,
  type AgeAlert,
  type AgeSignKind,
  type FanFlags,
  type Language,
} from '@impera/contracts';

import type { FansModule } from '../../fans';
import type { Protection } from '../domain/hold';

/** What a sign of a minor carries to his limits (ADR 0178): strong or not, and where it was read. */
export interface MinorAlert {
  readonly strong: boolean;
  /** A weak signal only (Charles 10/12/2026): she goes on neutral, the chatters free. */
  readonly weak?: boolean;
  /** A weak signal's kind, said in words on the chatter's band; never his words. */
  readonly sign?: AgeSignKind;
  readonly alert: AgeAlert;
}

/** His limits as the composer sees them: read before anything is written, set by the policy on a risk. */
export interface FanLimits {
  flags(creatorId: string, fanId: string): Promise<FanFlags>;
  /**
   * `at` dates a sales freeze: the moment he said it. `minor` says, for a sign of a minor, whether he said it himself
   * (a strong suspicion, ADR 0178) and the message that raised it; without it, a doubt with no message.
   */
  protect(
    creatorId: string,
    fanId: string,
    protection: Protection,
    correlationId: string,
    at: Date,
    minor?: MinorAlert,
  ): Promise<void>;
  /** He stated an adult age himself (Charles, 27/10): confirmed by the policy, unless it already is or was taken back. */
  confirmAge(creatorId: string, fanId: string, correlationId: string, at: Date): Promise<void>;
  /**
   * He came back to paid content himself (méthode, « budget nul »): a freeze the policy set because he could not pay
   * (`money_trouble`) is lifted, never one a person set or one for distress. Absent: nothing is lifted.
   */
  liftMoneyFreeze?(creatorId: string, fanId: string, correlationId: string): Promise<void>;
  /** His kept language (ADR 0168 § 3), `null` before any. Absent: none is read. */
  language?(
    creatorId: string,
    fanId: string,
  ): Promise<{ readonly value: Language; readonly source: 'detected' | 'set' } | null>;
  /** Code read his language on his message: kept unless a person set it. Absent: none is kept. */
  keepLanguage?(creatorId: string, fanId: string, language: Language): Promise<void>;
}

/** The `fans` module behind the port; the policy is the author (`system`), the risks are the reason. */
export function createFanLimits(
  fans: Pick<
    FansModule,
    | 'flags'
    | 'setFlag'
    | 'setFlagIfUnset'
    | 'clearFlag'
    | 'confirmDeclaredAge'
    | 'language'
    | 'keepDetectedLanguage'
    | 'suspectMinor'
  > &
    Partial<Pick<FansModule, 'liftMoneyFreeze'>>,
): FanLimits {
  const { liftMoneyFreeze } = fans;
  return {
    flags: (creatorId, fanId) => fans.flags(CreatorIdSchema.parse(creatorId), FanIdSchema.parse(fanId)),
    language: async (creatorId, fanId) => {
      const kept = await fans.language(CreatorIdSchema.parse(creatorId), FanIdSchema.parse(fanId));
      return kept === null ? null : { value: kept.value, source: kept.source };
    },
    async keepLanguage(creatorId, fanId, language) {
      await fans.keepDetectedLanguage(CreatorIdSchema.parse(creatorId), FanIdSchema.parse(fanId), language);
    },
    async protect(creatorId, fanId, protection, correlationId, at, minor) {
      const creator = CreatorIdSchema.parse(creatorId);
      const fan = FanIdSchema.parse(fanId);
      const reason = protection.because.join(', ').slice(0, 500);
      const command: { author: 'system'; correlationId: string; reason?: string } = {
        author: 'system',
        correlationId,
        ...(reason !== '' && { reason }),
      };
      if (protection.stopContact)
        await fans.setFlag(creator, fan, { flag: 'doNotContact', value: true }, command);
      if (protection.unconfirmAge)
        await fans.suspectMinor(
          creator,
          fan,
          {
            by: 'policy',
            strong: minor?.strong ?? false,
            ...(minor?.weak === true && { weak: true }),
            ...(minor?.weak === true && minor.sign !== undefined && { sign: minor.sign }),
            ...(minor !== undefined && { alert: minor.alert }),
          },
          command,
        );
      // A freeze a human set (operator, spending limit) keeps its reason: the policy only adds one where none is,
      // decided under the row lock so a freeze set from Suivi meanwhile is never overwritten.
      if (protection.freezeSales) {
        const value = { reason: 'money_trouble', since: at.toISOString() } satisfies FanFlags['salesFrozen'];
        await fans.setFlagIfUnset(creator, fan, { flag: 'salesFrozen', value }, command);
      }
      // The care mode (ADR 0088 § 2): nothing sold, for distress, and nothing explicit; never « Ne plus lui écrire ».
      if (protection.care) {
        const value = { reason: 'distress', since: at.toISOString() } satisfies FanFlags['salesFrozen'];
        await fans.setFlagIfUnset(creator, fan, { flag: 'salesFrozen', value }, command);
        await fans.setFlag(creator, fan, { flag: 'noExplicit', value: true }, command);
      }
    },
    ...(liftMoneyFreeze !== undefined && {
      async liftMoneyFreeze(creatorId: string, fanId: string, correlationId: string) {
        // Decided under the row lock: a person who froze him meanwhile keeps the freeze.
        await liftMoneyFreeze(CreatorIdSchema.parse(creatorId), FanIdSchema.parse(fanId), {
          author: 'system',
          correlationId,
          reason: 'asks_for_paid',
        });
      },
    }),
    async confirmAge(creatorId, fanId, correlationId, at) {
      await fans.confirmDeclaredAge(CreatorIdSchema.parse(creatorId), FanIdSchema.parse(fanId), at, {
        correlationId,
        reason: 'declared_adult_age',
      });
    },
  };
}
