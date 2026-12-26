import {
  FanAvailabilityRecordSchema,
  LanguageSchema,
  MEETING_REASONS,
  type FanFlags,
} from '@impera/contracts';
import { z } from 'zod';

import {
  NO_SALE_TROUBLE,
  offerSignals,
  protectionWhileAnswering,
  type ComposedTurn,
  type MeetingReason,
  type SaleTroubleSeen,
} from '../../agent/index';

/**
 * What production keeps of a fan between two of his messages, in `fans` and in the conversation's journal, and what the
 * playground keeps in memory (audit du 25/12): without it, he says he is broke and she sells to him two messages later,
 * which no real fan would see. One value, never changed in place: a branch goes back to the one before his message.
 */
export interface KeptOfHim {
  /** When the policy last let her offer: the cooldown. */
  readonly lastOfferAt: Date | null;
  /** His last fictive purchase: the pause after a purchase (ADR 0128 § 1). */
  readonly lastPurchaseAt: Date | null;
  /** His biggest fictive purchase, for the first price of a script (ADR 0098); `null`, none. */
  readonly biggestPurchaseCents: number | null;
  /** His age, unknown until he states an adult one, as for a real fan (P3-09). */
  readonly ageConfirmedAt: Date | null;
  /** Where the history stood when a human confirmed his age: what he wrote before says nothing more of it. */
  readonly confirmedIndex: number | null;
  /** When a weak signal of his age opened (the two levels on): she goes on neutral, his age taken back. */
  readonly weakSince: Date | null;
  /** Where his message that opened it is in the history: only what he writes after it counts as a second one. */
  readonly weakIndex: number | null;
  /** His sales frozen by the policy: he said he cannot pay, or he is in distress (ADR 0088 § 2). */
  readonly salesFrozen: { readonly reason: 'money_trouble' | 'distress'; readonly since: Date } | null;
  /** The care mode is open: she answers him with care until a manager closes it (ADR 0088). */
  readonly careOpen: boolean;
  /** ADR 0090: an order of his waits once she answered it. */
  readonly customOrderOpen: boolean;
  /** The replies of her objection bank he already received: never twice. */
  readonly usedObjectionReplies: readonly string[];
  /** When she last answered a sale gone wrong for him (ADR 0156). */
  readonly saleTrouble: SaleTroubleSeen;
  /** What she already answered him about meeting her (Charles 21/11): never the same reason twice. */
  readonly meeting: { readonly given: readonly MeetingReason[]; readonly teased: boolean };
  /** His proofs asked so far (method § 10.25.1). */
  readonly proofAsks: number;
  /** Her last short silence (Charles 23/12/2026), and where the history stood once she wrote her line. */
  readonly silence: { readonly since: Date; readonly until: Date; readonly fromIndex: number } | null;
}

export const NOTHING_KEPT: KeptOfHim = {
  lastOfferAt: null,
  lastPurchaseAt: null,
  biggestPurchaseCents: null,
  ageConfirmedAt: null,
  confirmedIndex: null,
  weakSince: null,
  weakIndex: null,
  salesFrozen: null,
  careOpen: false,
  customOrderOpen: false,
  usedObjectionReplies: [],
  saleTrouble: NO_SALE_TROUBLE,
  meeting: { given: [], teased: false },
  proofAsks: 0,
  silence: null,
};

const KeptOfHimSchema: z.ZodType<KeptOfHim> = z.object({
  lastOfferAt: z.coerce.date().nullable(),
  lastPurchaseAt: z.coerce.date().nullable(),
  biggestPurchaseCents: z.number().int().nullable(),
  ageConfirmedAt: z.coerce.date().nullable(),
  confirmedIndex: z.number().int().nullable(),
  weakSince: z.coerce.date().nullable(),
  weakIndex: z.number().int().nullable(),
  salesFrozen: z.object({ reason: z.enum(['money_trouble', 'distress']), since: z.coerce.date() }).nullable(),
  careOpen: z.boolean(),
  customOrderOpen: z.boolean(),
  usedObjectionReplies: z.array(z.string()),
  saleTrouble: z.object({
    paymentHelpAt: z.coerce.date().nullable(),
    complaintAt: z.coerce.date().nullable(),
  }),
  meeting: z.object({ given: z.array(z.enum(MEETING_REASONS)), teased: z.boolean() }),
  proofAsks: z.number().int(),
  silence: z
    .object({ since: z.coerce.date(), until: z.coerce.date(), fromIndex: z.number().int() })
    .nullable(),
});

/** All the session kept of him before one message, in a rating's moment (`RatedMoment.before`): a replay starts there. */
export const BeforeHisMessageSchema = z.object({
  his: KeptOfHimSchema,
  desire: z.object({ score: z.number(), at: z.coerce.date() }).nullable(),
  availability: FanAvailabilityRecordSchema.nullable(),
  language: LanguageSchema.nullable(),
  /** The notes only the brain may read (ADR 0085 § 9). */
  brainOnly: z.array(z.string()),
  salesFrozen: z.boolean(),
});
export type BeforeHisMessage = z.infer<typeof BeforeHisMessageSchema>;

const ADULT = 18;

/**
 * His age as already confirmed when his notes give an adult one: the presets' (« Âge : 34 ») and those he said himself
 * (« identité / âge : 34 »). For the ratings kept before `before`: a replay would otherwise ask it of a fan she knew.
 */
export function adultInNotes(notes: readonly string[]): boolean {
  return notes.some((note) => {
    const age = /(?:^|\/ )[âa]ge\s*:\s*(\d{1,3})\b/iu.exec(note)?.[1];
    return age !== undefined && Number(age) >= ADULT;
  });
}

/** His limits as `fans` would give them to her real drafts. */
export function hisFlagsOf(his: KeptOfHim): FanFlags {
  return {
    ...(his.weakSince !== null
      ? { ageDisputed: { since: his.weakSince.toISOString(), by: 'policy' as const, weak: true as const } }
      : his.ageConfirmedAt !== null && { ageConfirmedAt: his.ageConfirmedAt.toISOString() }),
    ...(his.salesFrozen !== null && {
      salesFrozen: { reason: his.salesFrozen.reason, since: his.salesFrozen.since.toISOString() },
    }),
    ...(his.careOpen && { noExplicit: true }),
  };
}

/** What is kept once a turn is composed, as `draft-composer` and `conversations` keep it. */
export function keptAfter(
  his: KeptOfHim,
  composed: ComposedTurn,
  turn: {
    readonly now: Date;
    /** Why she answered him with care on this turn; `null`, she did not. */
    readonly careSigns: readonly string[] | null;
    /** The length of the history once her answer is in it. */
    readonly nextIndex: number;
  },
): KeptOfHim {
  const { now, careSigns } = turn;
  const written = !composed.isBlocked;
  const { brief, customOrder, objectionReply, saleTrouble, meetingAnswer, shortSilenceUntil } = composed;
  return {
    ...his,
    salesFrozen: frozenAfter(his, brief, careSigns ?? [], now),
    careOpen: his.careOpen || careSigns !== null,
    ageConfirmedAt: his.ageConfirmedAt ?? (composed.ageDeclared === undefined ? null : now),
    customOrderOpen: his.customOrderOpen || (customOrder?.kind === 'reply' && customOrder.opens),
    proofAsks: his.proofAsks + (brief?.occasion === 'asks_proof' ? 1 : 0),
    ...(written && composed.voiceBrief?.action === 'offer' && { lastOfferAt: now }),
    ...(written &&
      objectionReply !== undefined && {
        usedObjectionReplies: [...his.usedObjectionReplies, objectionReply.replyId],
      }),
    ...(written &&
      saleTrouble?.kind === 'answer' && {
        saleTrouble: {
          ...his.saleTrouble,
          [saleTrouble.trouble === 'payment_help' ? 'paymentHelpAt' : 'complaintAt']: now,
        },
      }),
    ...(written &&
      meetingAnswer !== undefined && {
        meeting: {
          given:
            meetingAnswer.kind === 'reason'
              ? [...his.meeting.given, meetingAnswer.reason]
              : his.meeting.given,
          teased: his.meeting.teased || meetingAnswer.kind === 'tease',
        },
      }),
    ...(written &&
      shortSilenceUntil !== undefined && {
        silence: { since: now, until: shortSilenceUntil, fromIndex: turn.nextIndex },
      }),
  };
}

/** The freeze as `fans` keeps it: the first reason stays, and one for money is lifted when he asks for paid content. */
function frozenAfter(
  his: KeptOfHim,
  brief: ComposedTurn['brief'],
  careSigns: readonly string[],
  now: Date,
): KeptOfHim['salesFrozen'] {
  const cannotPay = brief !== undefined && protectionWhileAnswering(brief.risks).freezeSales;
  const lifted =
    his.salesFrozen?.reason === 'money_trouble' &&
    brief !== undefined &&
    !cannotPay &&
    !brief.risks.includes('no_budget') &&
    offerSignals(brief).fanAsksForPaid;
  const kept = lifted ? null : his.salesFrozen;
  if (kept !== null) return kept;
  if (cannotPay) return { reason: 'money_trouble', since: now };
  // Only a sign of distress freezes, never the care merely still open.
  return protectionWhileAnswering(careSigns).care ? { reason: 'distress', since: now } : null;
}
