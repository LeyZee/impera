import { z } from 'zod';

import { ConversationIdSchema, FanIdSchema, UserIdSchema } from './ids';

/**
 * What she tries to learn about a fan (P3-02): the lines of the agency's notes canvas on Reveal, as they are.
 * A slot is filled by an active fact of the same key (`fan_facts.key`).
 */
export const KycSlotSchema = z.enum([
  'first_name',
  'location',
  'age',
  'job',
  'hobbies',
  'desires',
  'situation',
]);
export type KycSlot = z.infer<typeof KycSlotSchema>;

/**
 * The slots the brain may ask about (ADR 0085 § 2): all but `desires`, which is still read and kept but never asked.
 * The code filters her `strategies.kyc.collect` before the prompt and the brain's `kycMissing` after it.
 */
export const KYC_ASKABLE: readonly KycSlot[] = KycSlotSchema.options.filter((slot) => slot !== 'desires');

/** The canvas line of each slot, word for word. */
export const KYC_SLOT_LABELS: Readonly<Record<KycSlot, string>> = {
  first_name: 'Prénom',
  location: 'Localisation',
  age: 'Âge',
  job: 'Métier',
  hobbies: 'Passions',
  desires: 'Envies',
  situation: 'Situation',
};

/**
 * `GET /v1/fans/:id/kyc?creatorId=` (P5-01): the canvas lines she has still to learn about him, among those her persona
 * collects (`strategies.kyc.collect`, all of them otherwise), in her order. A line is learnt once an active fact has
 * its slot as key; the Suivi says « À apprendre : Localisation, Métier », and nothing once the list is empty.
 */
export const FanKycViewSchema = z.object({ fanId: FanIdSchema, toLearn: z.array(KycSlotSchema) });
export type FanKycView = z.infer<typeof FanKycViewSchema>;

/** Why sales stopped for a fan: what he said, or a human's call. */
export const SalesFreezeReasonSchema = z.enum(['money_trouble', 'spending_limit', 'distress', 'operator']);
export type SalesFreezeReason = z.infer<typeof SalesFreezeReasonSchema>;

/**
 * Why his age went in doubt, as a form, never his words (ADR 0178): he said he is under 18 (`said_minor`), an indirect
 * sign (`age_sign`: a class, a birth year, a number alone), his card's age (`card_age`), a fantasy on minors
 * (`minor_fantasy`), or a person of the team (`team`).
 */
export const AgeAlertReasonSchema = z.enum(['said_minor', 'age_sign', 'card_age', 'minor_fantasy', 'team']);
export type AgeAlertReason = z.infer<typeof AgeAlertReasonSchema>;

/**
 * The kind of a weak signal on his age (Charles 10/12/2026, two levels), for the band to say it in words, never his
 * words: a number that may be his age, a school class, a school life.
 */
export const AgeSignKindSchema = z.enum(['number', 'class', 'school_life']);
export type AgeSignKind = z.infer<typeof AgeSignKindSchema>;

/** The message that raised a doubt on his age: its conversation and its date on the platform. */
export const AgeAlertSchema = z
  .object({
    reason: AgeAlertReasonSchema,
    conversationId: ConversationIdSchema.exactOptional(),
    /** When he wrote it on the platform; absent when no message raised it (his card, a person). */
    at: z.iso.datetime().exactOptional(),
    /** Read late, in a stored history: the card says both dates (scene 9). */
    readLate: z.literal(true).exactOptional(),
  })
  .strict();
export type AgeAlert = z.infer<typeof AgeAlertSchema>;

/** « Bloquer et signaler »: decided, then blocked in Reveal, then reported to Reveal's support, each by a person. */
export const MinorReportSchema = z
  .object({
    decidedAt: z.iso.datetime(),
    decidedBy: UserIdSchema,
    blockedAt: z.iso.datetime().exactOptional(),
    blockedBy: UserIdSchema.exactOptional(),
    reportedAt: z.iso.datetime().exactOptional(),
    reportedBy: UserIdSchema.exactOptional(),
  })
  .strict();
export type MinorReport = z.infer<typeof MinorReportSchema>;

export const AgeLiftRequestSchema = z
  .object({ at: z.iso.datetime(), by: UserIdSchema, reason: z.string().trim().min(1).max(500) })
  .strict();
export type AgeLiftRequest = z.infer<typeof AgeLiftRequestSchema>;

/**
 * Limits of a fan (`fans.flags`), read by the policy before any offer. Written by the policy when it detects a
 * risk, or by a human, never by a model alone; each change is a `domain_events` line with its author.
 */
export const FanFlagsSchema = z
  .object({
    /** When he was confirmed an adult: nothing explicit before. */
    ageConfirmedAt: z.iso.datetime().exactOptional(),
    /**
     * His age was taken back (a sign of a minor, or a human): his own statement no longer confirms it. Set with each
     * removal of `ageConfirmedAt`, lifted only by a human (P3-09).
     */
    ageDisputed: z
      .object({
        since: z.iso.datetime(),
        by: z.enum(['policy', 'human']),
        /**
         * A strong suspicion (decision of 03/12/2026, ADR 0178): he said himself, in so many words, an age under 18 or
         * that he is a minor. A doubt may become one, never the other way round.
         */
        strong: z.literal(true).exactOptional(),
        /**
         * A weak signal only (Charles 10/12/2026, the age doubt in two levels): a sign with another common reading, a
         * number alone she did not ask for, a class word alone. Lyah goes on neutral (nothing sexual, no sale, no
         * script, no follow-up), the chatters go on writing, the owner is told once. A second weak signal, or a real
         * sign, makes it a real doubt; never the other way round. Never with `strong`.
         */
        weak: z.literal(true).exactOptional(),
        /**
         * A weak signal's kind, for the chatter's band to say it in words, never his words. Kept here, on the lenient
         * object, and not in the strict `alert`: an extension or a server that does not know it drops it rather than
         * refuse his limits (Sécurité, #1302). Gone once the doubt is real.
         */
        sign: AgeSignKindSchema.exactOptional(),
        /** What raised it, and where: the card opens the conversation on that message. Never his words. */
        alert: AgeAlertSchema.exactOptional(),
      })
      .exactOptional(),
    /**
     * « Bloquer et signaler » (ADR 0178): who decided it and when, then each step a person ticks by hand, since Impera
     * cannot see Reveal. Never lifted: he stays muted in Impera.
     */
    minorReport: MinorReportSchema.exactOptional(),
    /**
     * A chatter asks for his doubt to be lifted, with a reason (ADR 0178 § 5): the owner or a manager accepts or
     * refuses it. Never a lift by itself.
     */
    ageLiftRequest: AgeLiftRequestSchema.exactOptional(),
    /** No offer, no sulking, no sales follow-up. */
    salesFrozen: z.object({ reason: SalesFreezeReasonSchema, since: z.iso.datetime() }).exactOptional(),
    /** A ceiling he set himself, in cents. */
    spendingLimitMinor: z.number().int().nonnegative().exactOptional(),
    /** Gentle only: no sulking either. */
    fragile: z.literal(true).exactOptional(),
    /** Suggestive only, never explicit, whatever his age (a human's call). */
    noExplicit: z.literal(true).exactOptional(),
    /** Nothing is written to him at all. */
    doNotContact: z.literal(true).exactOptional(),
  })
  .strict();
export type FanFlags = z.infer<typeof FanFlagsSchema>;

/** The name of one flag of a fan: what `fan_flag_set` and `fan_flag_cleared` say changed. */
export const FanFlagNameSchema = FanFlagsSchema.keyof();
export type FanFlagName = z.infer<typeof FanFlagNameSchema>;

/**
 * The limits a person or the policy lifts directly. Not `ageDisputed`: a dispute ends only when the owner or an active
 * manager confirms his age, with a reason (SUIVI-04); lifting it alone would let anyone confirm him after. Neither the
 * trace of « Bloquer et signaler » nor a chatter's request: their own routes (ADR 0178).
 */
export const ClearableFanFlagNameSchema = FanFlagNameSchema.exclude([
  'ageDisputed',
  'minorReport',
  'ageLiftRequest',
]);
export type ClearableFanFlagName = z.infer<typeof ClearableFanFlagNameSchema>;

/**
 * `GET /v1/fans/:id/flags`, and the answer of `PUT`: his limits now, and whether the reader may confirm his age once
 * it is disputed (a sign of a minor): the owner and an active manager only, with a written reason (SUIVI-04).
 */
export const FanFlagsViewSchema = z.object({
  fanId: FanIdSchema,
  flags: FanFlagsSchema,
  mayConfirmDisputedAge: z.boolean(),
});
export type FanFlagsView = z.infer<typeof FanFlagsViewSchema>;

const flagReason = z.string().trim().min(1).max(500).exactOptional();

/**
 * The highest ceiling a person sets, in cents (100 000 €): past it, a typing slip rather than his word. A ceiling of
 * 0 € is no ceiling but a freeze, which `salesFrozen` says.
 */
export const SPENDING_LIMIT_MAX_MINOR = 10_000_000;

/**
 * Refusals of `PUT /v1/fans/:id/flags` on a disputed age: not the owner nor an active manager (403), or no written
 * reason (400). The screen says which.
 */
export const AGE_DISPUTE_FORBIDDEN = 'age_dispute_forbidden';
export const AGE_DISPUTE_REASON_INVALID = 'age_dispute_reason_invalid';

/**
 * `PUT /v1/fans/:id/flags`: a human sets or lifts one limit. The server dates `ageConfirmedAt` and the start of a
 * freeze itself; a freeze says why, a ceiling says how much.
 */
export const SetFanFlagBodySchema = z.union([
  z.object({
    flag: z.enum(['ageConfirmedAt', 'fragile', 'noExplicit', 'doNotContact']),
    set: z.literal(true),
    reason: flagReason,
  }),
  z.object({
    flag: z.literal('salesFrozen'),
    set: z.literal(true),
    freezeReason: SalesFreezeReasonSchema,
    reason: flagReason,
  }),
  z.object({
    flag: z.literal('spendingLimitMinor'),
    set: z.literal(true),
    limitMinor: z.number().int().positive().max(SPENDING_LIMIT_MAX_MINOR),
    reason: flagReason,
  }),
  z.object({ flag: ClearableFanFlagNameSchema, set: z.literal(false), reason: flagReason }),
]);
export type SetFanFlagBody = z.infer<typeof SetFanFlagBodySchema>;

/**
 * `POST /v1/fans/:id/fragile/dismiss`: a human sets aside the AI's proposal to mark him « fragile » (ADR 0085 § 9, lot
 * b2). « Marquer fragile » is `PUT /v1/fans/:id/flags` like any limit; setting it aside asks for nothing else.
 */
export const FragileDismissalSchema = z.object({ fanId: FanIdSchema, dismissedAt: z.iso.datetime() });
export type FragileDismissal = z.infer<typeof FragileDismissalSchema>;

/**
 * Refusals around a fan whose age is in doubt (ADR 0178): his age is not in doubt (409), « Bloquer et signaler » was
 * decided, so no false alarm and no request (409), a strong suspicion is not lifted on a chatter's request (409), a
 * step ticked before the decision (409).
 */
export const AGE_NOT_DISPUTED = 'age_not_disputed_conflict';
export const MINOR_REPORTED = 'minor_reported_conflict';
export const AGE_LIFT_REQUEST_STRONG = 'age_lift_request_strong_conflict';
export const AGE_LIFT_REQUEST_MISSING = 'age_lift_request_missing_conflict';
export const MINOR_REPORT_STEP = 'minor_report_step_conflict';

/**
 * `POST /v1/fans/:id/minor-report` (ADR 0178 § 3), owner or a manager of her: `decide` is the press on « Bloquer et
 * signaler » (or « C'est un mineur » on a doubt), `blocked` and `reported` the two steps ticked by hand.
 */
export const MinorReportBodySchema = z.object({ step: z.enum(['decide', 'blocked', 'reported']) });
export type MinorReportBody = z.infer<typeof MinorReportBodySchema>;

/** `POST /v1/fans/:id/age-doubt`: a chatter who reads his conversation signals a doubt on his age; it cuts at once. */
export const AgeDoubtBodySchema = z.object({ reason: flagReason });
export type AgeDoubtBody = z.infer<typeof AgeDoubtBodySchema>;

/** `POST /v1/fans/:id/age-lift-request`: a chatter asks for the doubt to be lifted, with his reason. */
export const AgeLiftRequestBodySchema = z.object({ reason: z.string().trim().min(1).max(500) });
export type AgeLiftRequestBody = z.infer<typeof AgeLiftRequestBodySchema>;

/** `POST /v1/fans/:id/age-lift-request/decision`: the owner or a manager accepts (the doubt is lifted) or refuses. */
export const AgeLiftDecisionBodySchema = z.object({ accept: z.boolean() });
export type AgeLiftDecisionBody = z.infer<typeof AgeLiftDecisionBodySchema>;

/**
 * One fan whose age waits on a person (`GET /v1/fans/age-cases`, ADR 0178): his age in doubt, or « Bloquer et
 * signaler » decided and not yet ticked to the end. His pseudo and her account's handle on the platform, for the
 * message to Reveal's support; never his words.
 */
export const AgeCaseSchema = z.object({
  fanId: FanIdSchema,
  pseudo: z.string(),
  /** Her account on the platform, as the platform names it (`lea.demo`), never her first name of the card. */
  accountHandle: z.string(),
  flags: FanFlagsSchema,
  /** Who asked for the lift, as the team knows him; absent without a request. */
  requestedByName: z.string().exactOptional(),
});
export type AgeCase = z.infer<typeof AgeCaseSchema>;

export const AgeCasesSchema = z.object({ cases: z.array(AgeCaseSchema) });
export type AgeCases = z.infer<typeof AgeCasesSchema>;
