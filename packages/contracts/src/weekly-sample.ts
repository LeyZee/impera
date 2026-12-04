import { z } from 'zod';

import { ReviewExcerptLineSchema } from './chatter-review';
import { ConversationIdSchema, CreatorIdSchema, MessageIdSchema, TeamMemberIdSchema } from './ids';

/**
 * The week's sample of a chatter's review (method § 10.18, ADR 0170 § 33): each week, conversations drawn at random
 * among those where he wrote, read whole by the agent, shown to him once the owner gave his go. It counts no fault: the
 * counter stays the full review's (§ 29). The points' words are data the agent writes, never text of this repository.
 */

/** How many conversations a week draws, and how many when he has fewer (§ 10.18). */
export const WEEKLY_SAMPLE_SIZE = 5;
export const WEEKLY_SAMPLE_SIZE_FEW = 3;
/** A conversation counts as his when he wrote at least this many attributed messages in it that week. */
export const WEEKLY_SAMPLE_MIN_MESSAGES = 5;
/** At most three messages in the other way of doing it, as on a fault card (ADR 0170 § 12). */
export const SAMPLE_INSTEAD_MAX = 3;
/** The owner's reason for removing a point, in one line. */
export const SAMPLE_REMOVAL_REASON_MAX = 300;

export const WeeklySampleIdSchema = z.uuid().brand<'WeeklySampleId'>();
export type WeeklySampleId = z.infer<typeof WeeklySampleIdSchema>;
export const SamplePointIdSchema = z.uuid().brand<'SamplePointId'>();
export type SamplePointId = z.infer<typeof SamplePointIdSchema>;

/** A Monday, the week's first day in the agency's time zone. */
export const SampleWeekSchema = z.iso.date();

/** One point of the agent's reading of a drawn conversation (the `agent` module's output, checked at the border). */
export const SampledPointSchema = z.object({
  messageIds: z.array(MessageIdSchema).min(1).max(12),
  /** One line: what happened. */
  title: z.string().trim().min(1).max(160),
  /** What the fan felt, or why it works for a point done well. */
  felt: z.string().trim().min(1).max(600),
  /** Another way to do it, in the creator's voice; empty for a point done well. */
  instead: z.array(z.string().trim().min(1).max(400)).max(SAMPLE_INSTEAD_MAX),
  /** Guilt laid on the fan: fear of missing out overdone, sulking or whining that weighs, a purchase to be forgiven. */
  guilt: z.boolean(),
  /** The full review's remark when the point is a fault of the catalog: shown, never counted twice. */
  catalogRemarkId: z.uuid().optional(),
});
export type SampledPoint = z.infer<typeof SampledPointSchema>;

export const SampledConversationReviewSchema = z.object({
  good: z.array(SampledPointSchema).max(6),
  bad: z.array(SampledPointSchema).max(6),
});
export type SampledConversationReview = z.infer<typeof SampledConversationReviewSchema>;

/** A point as the screens show it. `removed` is the owner's only: the chatter never receives a removed point. */
export const SamplePointViewSchema = z.object({
  pointId: SamplePointIdSchema,
  kind: z.enum(['good', 'bad']),
  title: z.string(),
  felt: z.string(),
  instead: z.array(z.string()),
  guilt: z.boolean(),
  /** Already a remark of the full review: said, not counted again. */
  alreadyCounted: z.boolean(),
  excerpt: z.array(ReviewExcerptLineSchema),
  removed: z.object({ reason: z.string().nullable() }).nullable(),
});
export type SamplePointView = z.infer<typeof SamplePointViewSchema>;

export const SampleConversationViewSchema = z.object({
  conversationId: ConversationIdSchema,
  /** When the drawn week's exchange began, for « mar. 1er déc. ». */
  firstAt: z.iso.datetime({ offset: true }).nullable(),
  /** His attributed messages in it that week. */
  memberMessages: z.number().int().nonnegative(),
  points: z.array(SamplePointViewSchema),
});
export type SampleConversationView = z.infer<typeof SampleConversationViewSchema>;

export const WeeklySampleViewSchema = z.object({
  sampleId: WeeklySampleIdSchema,
  creatorId: CreatorIdSchema,
  creatorName: z.string(),
  memberId: TeamMemberIdSchema,
  memberName: z.string(),
  weekStart: SampleWeekSchema,
  status: z.enum(['pending', 'approved']),
  conversations: z.array(SampleConversationViewSchema),
});
export type WeeklySampleView = z.infer<typeof WeeklySampleViewSchema>;

/** The owner's queue: the newest pending sample of each chatter and creator; an older one expired with it. */
export const SampleQueueSchema = z.object({ samples: z.array(WeeklySampleViewSchema) });
export type SampleQueue = z.infer<typeof SampleQueueSchema>;

/** The chatter's newest approved samples, one per creator he chats for. */
export const MyWeeklySamplesSchema = z.object({ samples: z.array(WeeklySampleViewSchema) });
export type MyWeeklySamples = z.infer<typeof MyWeeklySamplesSchema>;

export const SampleParamsSchema = z.object({ sampleId: WeeklySampleIdSchema });
export const SamplePointParamsSchema = z.object({
  sampleId: WeeklySampleIdSchema,
  pointId: SamplePointIdSchema,
});
export const RemoveSamplePointBodySchema = z.object({
  reason: z.string().trim().max(SAMPLE_REMOVAL_REASON_MAX).nullable(),
});
export type RemoveSamplePointBody = z.infer<typeof RemoveSamplePointBodySchema>;

/**
 * Error codes of the week's sample: `sample_not_found` 404, a sample that does not exist, is not pending any more or
 * is not the owner's to see ; `sample_point_not_found` 404, a point outside the sample.
 */
export const WEEKLY_SAMPLE_ERROR_CODES = ['sample_not_found', 'sample_point_not_found'] as const;
