import type { FanFlags } from '@impera/contracts';

/**
 * A paid message she sent him that he has not bought, as the relaunch reads it (ADR 0101 § 27). `inScript` is whether
 * it belongs to a script: a step of one of his script runs, a media of a step of her catalogue, or a sending of
 * Reveal's script history; `null` when it could not be told, which the code reads as « yes ».
 */
export interface UnpaidPpv {
  readonly messageId: string;
  readonly sentAt: Date;
  readonly priceMinor: number;
  readonly inScript: boolean | null;
  /** The AI already relaunched it once: never twice. */
  readonly relaunched: boolean;
}

/** What the relaunch reads of the moment. */
export interface PpvRelaunchMoment {
  readonly now: Date;
  /** She writes to him herself (automatic mode): in copilot, the chatter sends, and his message is a human's. */
  readonly automatic: boolean;
  readonly flags: FanFlags;
  /** The owner's window after the sending (ADR 0101 § 26), in hours: unset, she never relaunches. */
  readonly afterSendHours: number | null;
  /** He refused it, or said no to an offer since it was sent: no relaunch after a refusal (method). */
  readonly refusedSince: boolean;
  /** A purchase since it was sent: she lets the pause after a purchase run (ADR 0128 § A). */
  readonly boughtSince: boolean;
  readonly unpaid: readonly UnpaidPpv[];
}

export type PpvRelaunchDecision =
  | { readonly kind: 'relaunch'; readonly messageId: string; readonly priceMinor: number }
  | {
      readonly kind: 'none';
      readonly reason:
        'not_automatic' | 'window_unset' | 'fan_closed' | 'refused' | 'bought_since' | 'nothing_to_relaunch';
    };

const HOUR_MS = 3_600_000;

/**
 * @public
 * Whether she may relaunch a PPV he has not bought (ADR 0101 § 27), decided by code alone, never by the model:
 * - only when she writes herself, with the owner's window set, to a fan she may sell to (no contact, distress, frozen
 *   sales or a doubt on his age: never);
 * - never after a refusal, nor right after a purchase;
 * - **never a PPV of a script, nor one it cannot tell** (`inScript` not `false`): a script sent is burnt, only ADR 0128
 *   replays it, by another variant of its teasing, to a fan who bought nothing (Charles, 03/12/2026: « On relance
 *   jamais un script qui a déjà été joué »);
 * - never one she already relaunched, nor one sent before the window;
 * - the latest such PPV, one at a time. Its price never changes: the relaunch is a word, never a discount.
 */
export function ppvRelaunchDecision(moment: PpvRelaunchMoment): PpvRelaunchDecision {
  if (!moment.automatic) return { kind: 'none', reason: 'not_automatic' };
  if (moment.afterSendHours === null) return { kind: 'none', reason: 'window_unset' };
  const { flags } = moment;
  if (
    flags.doNotContact === true ||
    flags.salesFrozen !== undefined ||
    flags.ageDisputed !== undefined ||
    flags.ageConfirmedAt === undefined
  ) {
    return { kind: 'none', reason: 'fan_closed' };
  }
  if (moment.refusedSince) return { kind: 'none', reason: 'refused' };
  if (moment.boughtSince) return { kind: 'none', reason: 'bought_since' };
  const opens = moment.now.getTime() - moment.afterSendHours * HOUR_MS;
  const [latest] = moment.unpaid
    .filter(
      (one) =>
        one.inScript === false &&
        !one.relaunched &&
        one.priceMinor > 0 &&
        one.sentAt.getTime() >= opens &&
        one.sentAt.getTime() <= moment.now.getTime(),
    )
    .sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
  if (latest === undefined) return { kind: 'none', reason: 'nothing_to_relaunch' };
  return { kind: 'relaunch', messageId: latest.messageId, priceMinor: latest.priceMinor };
}
