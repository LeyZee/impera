import { z } from 'zod';

import { DraftStatusSchema } from './enums';
import { ConversationIdSchema } from './ids';

/**
 * Her round of the waiting conversations and the nudges Lyah judges herself (« La ronde », « Relances jugées par Lyah »,
 * plan de lancement du 24/12/2026), per creator, set by the owner. Every number is hers to type: none is in the
 * repository, and a rule left out is off, so nothing is answered later nor written first until the owner says so.
 */

/** The round: which messages still waiting are answered, and how many at most each time it goes by. */
export const WaitingRoundSettingSchema = z.strictObject({
  /** A message older than this is left to a human: she does not come back on it by herself. */
  maxWaitDays: z.number().int().min(1).max(365),
  /** The conversations put back in the queue by one round, payers first; the others wait for the next one. */
  maxPerRound: z.number().int().min(1).max(500),
});
export type WaitingRoundSetting = z.infer<typeof WaitingRoundSettingSchema>;

/** Hours without a message either way before she may write first, by tier; `null`: never to this tier. */
const QuietHoursSchema = z
  .number()
  .int()
  .min(1)
  .max(24 * 90)
  .nullable();

/** The nudges a fan may get, and when. Lyah may always do less than this, never more: code holds every number. */
export const NudgeSettingSchema = z
  .strictObject({
    enabled: z.boolean(),
    quietHours: z.strictObject({
      whale: QuietHoursSchema,
      very_good: QuietHoursSchema,
      good: QuietHoursSchema,
      payer: QuietHoursSchema,
      new: QuietHoursSchema,
    }),
    /** To one fan in a day of hers; the second only if he answered the first. */
    maxPerDay: z.number().int().min(1).max(2),
    /** Hours without a message before the second of the day; `null` when there is none. */
    secondAfterHours: z.number().int().min(1).max(23).nullable(),
    /** After one he left unanswered, the hours before another. */
    unansweredWaitHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 90),
    /** From this many unanswered in a row, the days below decide instead of his tier. */
    unansweredBeforeSpacing: z.number().int().min(1).max(10),
    /**
     * Days since his last message, rising: her last tries, one each, then nothing until he writes. The only ones a fan
     * without a tier (he never paid and is no longer new) ever gets; empty, he gets none.
     */
    spacedDays: z.array(z.number().int().min(1).max(365)).max(10),
    /** Hours after a message the platform or a Mass DM sent him before one of hers. */
    afterMassMessageHours: z
      .number()
      .int()
      .min(0)
      .max(24 * 7),
    /** Over all her fans, in a day of hers. */
    maxPerDayAllFans: z.number().int().min(1).max(1_000),
    /** Waiting for a person's decision at once: no more is written than the team can read. */
    maxAwaiting: z.number().int().min(1).max(200),
    /** A nudge nobody decided in this many hours falls: it was written for its moment. */
    validHours: z.number().int().min(1).max(72),
  })
  .refine((s) => (s.maxPerDay === 2) === (s.secondAfterHours !== null), {
    path: ['secondAfterHours'],
    message: 'Une deuxième relance le même jour demande son délai',
  })
  .refine((s) => s.spacedDays.every((days, index) => index === 0 || days > (s.spacedDays[index - 1] ?? 0)), {
    path: ['spacedDays'],
    message: 'Les jours montent',
  });
export type NudgeSetting = z.infer<typeof NudgeSettingSchema>;

/** `creators.settings.outreach`: each rule absent (`null`) is off. */
export const OutreachSettingSchema = z
  .strictObject({
    waitingRound: WaitingRoundSettingSchema.nullable().default(null),
    nudges: NudgeSettingSchema.nullable().default(null),
  })
  .refine((s) => s.nudges?.enabled !== true || s.waitingRound !== null, {
    path: ['nudges'],
    message: 'Les relances demandent la ronde : elle répond d’abord à ceux qui attendent',
  });
export type OutreachSetting = z.infer<typeof OutreachSettingSchema>;

/**
 * What a nudge takes up, as the brain names it. The first three rest on something true between them; the last three
 * are for when there is none, and never come twice in a row to the same fan (code).
 */
export const NUDGE_KINDS = [
  'his_life',
  'her_promise',
  'shared_memory',
  'her_day',
  'playful',
  'question',
] as const;
export const NudgeKindSchema = z.enum(NUDGE_KINDS);
export type NudgeKind = z.infer<typeof NudgeKindSchema>;

/** The kinds that rest on nothing he said: a hook. */
export const NUDGE_HOOKS: ReadonlySet<NudgeKind> = new Set(['her_day', 'playful', 'question']);

/** The furthest day the brain may put a fan off to: past it, she looks at him again. */
export const NUDGE_WAIT_MAX_DAYS = 30;

/**
 * What the brain says of one fan the code lets her write to (`brain/nudge`): write now, on what, or wait until a day,
 * and why in one line for the team. Code checks the day and the kind, and never lets it widen what the owner set.
 */
export const NudgeVerdictSchema = z
  .strictObject({
    decision: z.enum(['write', 'wait']),
    reason: z.string().trim().min(1).max(300),
    kind: NudgeKindSchema.nullable(),
    /** What her message takes up, for the voice; `null` when she waits. */
    angle: z.string().trim().min(1).max(400).nullable(),
    /** The day she looks at him again, `AAAA-MM-JJ`; `null` when she writes. */
    waitUntil: z.iso.date().nullable(),
  })
  .refine((v) => v.decision !== 'write' || (v.kind !== null && v.angle !== null), {
    path: ['angle'],
    message: 'Écrire demande une raison de le faire',
  });
export type NudgeVerdict = z.infer<typeof NudgeVerdictSchema>;

/** What she settled of one fan: her message is written, she waits until a day, or code dropped what she wrote. */
export const NUDGE_DECISIONS = ['write', 'wait', 'refused'] as const;

/** The fans one read lists at most: the day's latest decisions first. */
export const NUDGE_DECISIONS_LISTED = 200;

/**
 * « Ce qu'elle a décidé aujourd'hui » (ADR 0208): her last decision of each fan she looked at since her day began, on
 * her clock, with her reason. The owner's alone.
 */
export const NudgeDecisionsViewSchema = z.object({
  /** Her messages a person still has to read, whatever the day they were written; the oldest one first. */
  toApprove: z.object({
    count: z.number().int().min(0),
    conversationId: ConversationIdSchema.nullable(),
  }),
  /** When she next looks at whom she might write to; `null` when her hours open on no round within a week. */
  nextLookAt: z.iso.datetime().nullable(),
  /** The fans she decided of today; more than `items` when the day is long. */
  total: z.number().int().min(0),
  items: z.array(
    z.object({
      conversationId: ConversationIdSchema,
      fanDisplayName: z.string().nullable(),
      decision: z.enum(NUDGE_DECISIONS),
      decidedAt: z.iso.datetime(),
      /** The moment she looks at him again. */
      until: z.iso.datetime(),
      reason: z.string().nullable(),
      /** Why code dropped it: a code, never the text she had written. */
      code: z.string().nullable(),
      /** Where the message she wrote stands; `null` when she wrote none. */
      draftStatus: DraftStatusSchema.nullable(),
    }),
  ),
});
export type NudgeDecisionsView = z.infer<typeof NudgeDecisionsViewSchema>;
