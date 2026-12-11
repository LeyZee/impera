import { z } from 'zod';

import { CreatorIdSchema, OwnerPriorityIdSchema, TeamMemberIdSchema } from './ids';
import { CalendarDaySchema } from './team-members';

/*
 * Le bilan de la semaine du propriétaire (ADR 0194): what its parts read, counted by the code. Counts and amounts
 * only, never a fan, an extract nor a Reveal member's name.
 */

const count = z.number().int().nonnegative();

/**
 * One chatter's shifts of the week (ADR 0194 § 2, item 7): those over by the time read, not cancelled. Late: taken
 * (« Je prends mon poste ») after its start; missed: never taken. Compared to himself, never ranked.
 */
export const WeekMemberShiftsSchema = z.strictObject({
  memberId: TeamMemberIdSchema,
  shifts: count,
  /** Minutes on shift inside the week, from its start to its end or the minute it was stopped. */
  minutes: count,
  late: count,
  /** Whole minutes after their start, the late shifts together. */
  lateMinutes: count,
  missed: count,
});
export type WeekMemberShifts = z.infer<typeof WeekMemberShiftsSchema>;

export const WeekShiftsSchema = z.strictObject({ members: z.array(WeekMemberShiftsSchema) });
export type WeekShifts = z.infer<typeof WeekShiftsSchema>;

/*
 * His settings for the review (ADR 0194 § 2): what the code never writes itself (CLAUDE.md, rule 8 bis). Absent, what
 * depends on it is off: no basket bands, no priorities asked, the « À toi de jouer » lines all shown.
 */

/** The most basket bounds, priorities and action lines a setting can hold: a technical ceiling, not the method. */
export const OWNER_REVIEW_BOUNDS_MAX = 8;
export const OWNER_PRIORITIES_CEILING = 10;
export const OWNER_ACTION_LINES_CEILING = 20;

export const OwnerReviewSettingsSchema = z.strictObject({
  /** The upper bounds of the basket bands, in euro cents, rising: a buyer's week falls in the first band it fits. */
  basketBoundsMinor: z
    .array(z.number().int().positive().max(100_000_000))
    .max(OWNER_REVIEW_BOUNDS_MAX)
    .refine((bounds) => bounds.every((bound, index) => index === 0 || bound > (bounds[index - 1] ?? 0)), {
      message: 'Des bornes croissantes',
    }),
  /**
   * The basket band he aims at, by its place from 0 (the band under the first bound); the screen draws it in full and
   * the others muted. `null`, or absent from a setting saved before it, aims at none.
   */
  basketTargetBand: z.number().int().min(0).max(OWNER_REVIEW_BOUNDS_MAX).nullable().default(null),
  /** How many priorities he may write for a week; `null` asks none. */
  prioritiesMax: z.number().int().min(1).max(OWNER_PRIORITIES_CEILING).nullable(),
  /** How many « À toi de jouer » lines show; `null` shows them all. */
  actionLinesMax: z.number().int().min(1).max(OWNER_ACTION_LINES_CEILING).nullable(),
  /**
   * The hour of Monday, in the agency's zone, from which the week just over is computed (ADR 0194 § 1, item 2);
   * `null`, or absent from a setting saved before it, computes none.
   */
  reviewHour: z.number().int().min(0).max(23).nullable().default(null),
});
export type OwnerReviewSettings = z.infer<typeof OwnerReviewSettingsSchema>;

/** `GET /v1/weekly-review/settings` (owner): `null` while he has set nothing. */
export const OwnerReviewSettingsReadSchema = z.strictObject({
  settings: OwnerReviewSettingsSchema.nullable(),
});
export type OwnerReviewSettingsRead = z.infer<typeof OwnerReviewSettingsReadSchema>;

/** A priority's text: short, his words, shown escaped, never in a prompt, a push nor the MCP (avis Sécurité, 11/12). */
export const OWNER_PRIORITY_TEXT_MAX = 200;
export const OwnerPriorityTextSchema = z.string().trim().min(1).max(OWNER_PRIORITY_TEXT_MAX);

/** How the next Monday's review asked him about it: done, not done, or not answered yet. */
export const OWNER_PRIORITY_OUTCOMES = ['done', 'not_done'] as const;
export const OwnerPriorityOutcomeSchema = z.enum(OWNER_PRIORITY_OUTCOMES);
export type OwnerPriorityOutcome = z.infer<typeof OwnerPriorityOutcomeSchema>;

export const OwnerPrioritySchema = z.strictObject({
  id: OwnerPriorityIdSchema,
  /** The Monday of the week it is for. */
  week: CalendarDaySchema,
  position: z.number().int().min(1).max(OWNER_PRIORITIES_CEILING),
  text: OwnerPriorityTextSchema,
  outcome: OwnerPriorityOutcomeSchema.nullable(),
});
export type OwnerPriority = z.infer<typeof OwnerPrioritySchema>;

/** `GET /v1/weekly-review/priorities?week=` (owner): that week's, in order. */
export const OwnerPrioritiesQuerySchema = z.strictObject({ week: CalendarDaySchema });
export const OwnerPrioritiesSchema = z.strictObject({ priorities: z.array(OwnerPrioritySchema) });
export type OwnerPriorities = z.infer<typeof OwnerPrioritiesSchema>;

/**
 * `PUT /v1/weekly-review/priorities/:week` (owner): the week's list as he leaves it, in order. A new `id` is added, a
 * known one keeps its outcome and takes the new text; one left out is kept, never deleted, out of the list.
 */
export const OwnerPrioritiesParamsSchema = z.strictObject({ week: CalendarDaySchema });
export const PutOwnerPrioritiesBodySchema = z.strictObject({
  priorities: z
    .array(z.strictObject({ id: OwnerPriorityIdSchema, text: OwnerPriorityTextSchema }))
    .max(OWNER_PRIORITIES_CEILING),
});
export type PutOwnerPrioritiesBody = z.infer<typeof PutOwnerPrioritiesBodySchema>;

/** `PUT /v1/weekly-review/priorities/:week/:id/outcome` (owner): done or not, answered on the next review. */
export const OwnerPriorityOutcomeParamsSchema = z.strictObject({
  week: CalendarDaySchema,
  id: OwnerPriorityIdSchema,
});
export const PutOwnerPriorityOutcomeBodySchema = z.strictObject({ outcome: OwnerPriorityOutcomeSchema });

/** More priorities than his setting allows, or none allowed. */
export const OWNER_PRIORITIES_TOO_MANY = 'owner_priorities_too_many_unprocessable';
/** A day that is not a Monday. */
export const OWNER_REVIEW_WEEK_UNPROCESSABLE = 'owner_review_week_unprocessable';

/**
 * One basket band of the week (ADR 0194 § 2, item 5): the fans who bought that week for a total in the band, and that
 * total. `upToMinor` is the band's upper bound in euro cents, the owner's setting; `null` for the band above the last.
 */
export const WeekBuyerBandSchema = z.strictObject({
  upToMinor: z.number().int().positive().nullable(),
  buyers: z.number().int().nonnegative(),
  revenueMinor: z.number().int().nonnegative(),
});
export type WeekBuyerBand = z.infer<typeof WeekBuyerBandSchema>;

/**
 * The buyers of a scope (one creator or the agency) over the week: how many bought, how many for the first time, by
 * band, and how much the ten first fans weigh (`topTenMinor` of `revenueMinor`; the screen makes the share).
 */
export const WeekBuyersScopeSchema = z.strictObject({
  buyers: z.number().int().nonnegative(),
  newBuyers: z.number().int().nonnegative(),
  revenueMinor: z.number().int().nonnegative(),
  topTenMinor: z.number().int().nonnegative(),
  bands: z.array(WeekBuyerBandSchema),
});
export type WeekBuyersScope = z.infer<typeof WeekBuyersScopeSchema>;

export const WeekBuyersSchema = z.strictObject({
  agency: WeekBuyersScopeSchema,
  creators: z.array(z.strictObject({ creatorId: CreatorIdSchema, buyers: WeekBuyersScopeSchema })),
  /** Fans paid in dollars left out, with no rate to bring them to euros. */
  dollarsUnconverted: z.boolean(),
});
export type WeekBuyers = z.infer<typeof WeekBuyersSchema>;

/** One chatter's week (ADR 0194 § 2, item 7): his shifts, and what he cost, an estimate; `null` where not read. */
export const WeekChatterSchema = WeekMemberShiftsSchema.extend({
  netEurMinor: z.number().int().nonnegative().nullable(),
  commissionMinor: z.number().int().nonnegative().nullable(),
}).strict();
export type WeekChatter = z.infer<typeof WeekChatterSchema>;

/**
 * What the agency kept over the week (ADR 0194 § 2, item 4): its part of the net, less the chatters' commissions
 * (an estimate while the fortnight is open) and the AI's cost. In euro cents; the margin may be negative.
 */
export const WeekMarginSchema = z.strictObject({
  agencyMinor: z.number().int(),
  chattersMinor: z.number().int().nonnegative(),
  aiMinor: z.number().int().nonnegative(),
  marginMinor: z.number().int(),
  /** The chatters' cost is the fortnight's draft shared out, not a closed statement. */
  estimated: z.boolean(),
});
export type WeekMargin = z.infer<typeof WeekMarginSchema>;

/** The objective of the week (ADR 0194 § 2, item 1): each day's share of its month's objectives, summed. */
export const WeekObjectiveSchema = z.strictObject({
  /** `null` while no objective of those months is set. */
  objectiveMinor: z.number().int().nonnegative().nullable(),
});
export type WeekObjective = z.infer<typeof WeekObjectiveSchema>;

/** What the review measures that the code does not count yet: shown « pas encore mesurée », never zero. */
export const OWNER_REVIEW_UNMEASURED = [
  'actions',
  'burned_fans',
  'red_lines',
  'missed_revenue',
  'lyah_cuts',
  'week_dates',
] as const;
export const OwnerReviewUnmeasuredSchema = z.enum(OWNER_REVIEW_UNMEASURED);
