import { z } from 'zod';

import { CreatorIdSchema } from './ids';

/*
 * « Ton point du matin » (ADR 0202): yesterday as the owner reads it once, each morning. Counts and amounts only, from
 * the reads his Dashboard already makes: never a fan, an extract nor a member. His account's alone.
 */

const count = z.number().int().nonnegative();
const cents = z.number().int();

/** The days before yesterday the « no sale » rule looks at. */
export const MORNING_BRIEF_DAYS_BEFORE = 7;

/** The hour a brief is set on before he chooses one. */
export const MORNING_BRIEF_DEFAULT_HOUR = 9;

export const MorningBriefSettingsSchema = z.strictObject({
  /** Off, neither the notification nor the card. */
  enabled: z.boolean(),
  /** From this hour, in the sales' time zone. */
  hour: z.number().int().min(0).max(23),
  /**
   * A creator without a sale yesterday is flagged when she sold on at least this many of the seven days before; null
   * flags nobody. His choice: the code never writes one.
   */
  silentFromDays: z.number().int().min(1).max(MORNING_BRIEF_DAYS_BEFORE).nullable(),
});
export type MorningBriefSettings = z.infer<typeof MorningBriefSettingsSchema>;

export const MorningBriefCreatorSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  name: z.string().min(1),
  revenueMinor: cents,
  sales: count,
  /** Of her sales yesterday, those of the agent's account. */
  agentSales: count,
  /** Yesterday and the seven days before it, in order. */
  days: z
    .array(z.strictObject({ day: z.iso.date(), revenueMinor: cents }))
    .length(MORNING_BRIEF_DAYS_BEFORE + 1),
  /** No sale yesterday although she usually sells, by his setting; never while yesterday is not fully read. */
  silent: z.boolean(),
});
export type MorningBriefCreator = z.infer<typeof MorningBriefCreatorSchema>;

export const MorningBriefSchema = z.strictObject({
  /** Yesterday, in the sales' time zone. */
  day: z.iso.date(),
  timeZone: z.string().min(1),
  reading: z.strictObject({
    /** Every register was read since midnight: yesterday's figures are final. */
    complete: z.boolean(),
    /** A register no longer reads: its key is to be given again. */
    stopped: z.boolean(),
    /** The register read the longest ago. */
    lastReadAt: z.iso.datetime().nullable(),
  }),
  totalMinor: cents,
  /** The average of the last same days of the week the register holds, four at most; null without one. */
  usual: z.strictObject({ averageMinor: cents, weeks: z.number().int().min(1).max(4) }).nullable(),
  /** What each day left of the month must bring for its objective, today counted; 0 once reached; null without one. */
  pace: z.strictObject({ month: z.iso.date(), perDayMinor: count }).nullable(),
  /** The silent ones first, then the largest revenue. */
  creators: z.array(MorningBriefCreatorSchema),
  /** Since midnight; null when nothing happened. */
  since: z
    .strictObject({
      revenueMinor: cents,
      agent: z.strictObject({
        conversations: count,
        sales: count,
        creatorIds: z.array(CreatorIdSchema),
      }),
    })
    .nullable(),
});
export type MorningBrief = z.infer<typeof MorningBriefSchema>;

/** `GET /v1/morning-brief`: null while it is off, before its hour, once seen, or without a sales register. */
export const MorningBriefReadSchema = z.strictObject({ brief: MorningBriefSchema.nullable() });

/** `PUT /v1/morning-brief/seen`: « C'est vu », the day of the brief he read. Replayable. */
export const MorningBriefSeenBodySchema = z.strictObject({ day: z.iso.date() });
