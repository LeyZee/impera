import { z } from 'zod';

import { ChatterBenchmarksSchema } from './chatter-benchmarks';
import { ReviewExcerptLineSchema } from './chatter-review';
import { CreatorIdSchema } from './ids';
import { CurrencySchema } from './money';

/**
 * « Mon bilan » of a period (ADR 0170 § 45, method § 10.18-31, maquette « mon-bilan » validée le 10/12/2026): the
 * self-assessment first, then the review in the order of the method, then the midway point. Every sentence here is
 * data (the owner's questions, the agent's reading, the chatter's own words), never text of this repository; every
 * count of the form (questions, axes, objectives, sentences) comes with the review, set by the owner (rule 8 bis).
 */

export const PeriodReviewIdSchema = z.uuid().brand<'PeriodReviewId'>();
export type PeriodReviewId = z.infer<typeof PeriodReviewIdSchema>;

/** A score of the self-assessment, from 1 to 5 (the scale of the maquette). */
export const SELF_SCORE_MIN = 1;
export const SELF_SCORE_MAX = 5;
export const SelfScoreSchema = z.number().int().min(SELF_SCORE_MIN).max(SELF_SCORE_MAX);

/** Technical bounds only: what a screen can hold. */
export const SELF_QUESTIONS_MAX = 10;
export const TAKEAWAYS_MAX = 5;
export const TAKEAWAY_MAX = 300;

/** One question of the self-assessment, as the owner wrote it in the base. */
export const SelfQuestionSchema = z.object({
  id: z.uuid(),
  text: z.string().min(1),
  /** What 1 means and what 5 means, under the scale. */
  low: z.string(),
  high: z.string(),
});
export type SelfQuestion = z.infer<typeof SelfQuestionSchema>;

export const SelfAnswerSchema = z.object({ questionId: z.uuid(), score: SelfScoreSchema });
export type SelfAnswer = z.infer<typeof SelfAnswerSchema>;

/** « Toi et ton bilan »: his score beside what his conversations show. */
export const SelfComparisonSchema = z.object({
  questionId: z.uuid(),
  score: SelfScoreSchema,
  /** His conversations sit under his own score. */
  below: z.boolean(),
  finding: z.string(),
});
export type SelfComparison = z.infer<typeof SelfComparisonSchema>;

const AmountRangeSchema = z
  .object({
    lowMinor: z.number().int().nonnegative(),
    highMinor: z.number().int().nonnegative(),
    currency: CurrencySchema,
  })
  .refine((r) => r.lowMinor <= r.highMinor, { message: 'Fourchette à l’envers.' });
export type AmountRange = z.infer<typeof AmountRangeSchema>;

/** A mistake of an axis (§ 26): the excerpt redrawn from the base, what the fan felt, what he could have written. */
export const PeriodCardSchema = z.object({
  id: z.uuid(),
  occurredAt: z.iso.datetime({ offset: true }),
  /** A fault of omission (§ 42): what was not done over the period, not a message he wrote. */
  omission: z.boolean(),
  excerpt: z.array(ReviewExcerptLineSchema),
  felt: z.string(),
  /** What he could have written, one bubble each. */
  better: z.array(z.string()),
  /** The rule in one line, as the grid words it in the base. */
  rule: z.string(),
});
export type PeriodCard = z.infer<typeof PeriodCardSchema>;

/** A red line (levels B and C): apart, before the axes, with what follows if it happens again. */
export const RedLineSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  excerpt: z.array(ReviewExcerptLineSchema),
  happened: z.string(),
  impact: z.string(),
  better: z.array(z.string()),
  rule: z.string(),
  ifRepeated: z.string(),
});
export type RedLine = z.infer<typeof RedLineSchema>;

/** A « si… alors… » reflex. */
export const ReflexSchema = z.object({ when: z.string(), then: z.string() });
export type Reflex = z.infer<typeof ReflexSchema>;

/** An axis of progress: why, what it cost (an estimated range, or words when it cannot be priced), its cards. */
export const ReviewAxisSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  why: z.string(),
  cost: AmountRangeSchema.nullable(),
  /** When the cost cannot be priced: what it costs instead. */
  costWords: z.string().nullable(),
  cards: z.array(PeriodCardSchema),
  reflex: ReflexSchema,
});
export type ReviewAxis = z.infer<typeof ReviewAxisSchema>;

/** A figure an objective follows, as the benchmarks give it. */
export const ObjectiveUnitSchema = z.enum(['count', 'percent', 'seconds']);
export type ObjectiveUnit = z.infer<typeof ObjectiveUnitSchema>;

export const ReviewObjectiveSchema = z.object({
  label: z.string(),
  unit: ObjectiveUnitSchema,
  /** Whether more is better (offers made) or less (a delay, fans left without an answer). */
  aim: z.enum(['more', 'less']),
  from: z.number().nonnegative(),
  /** Where he stands today; null before any figure of the new period. */
  now: z.number().nonnegative().nullable(),
  target: z.number().nonnegative(),
});
export type ReviewObjective = z.infer<typeof ReviewObjectiveSchema>;

/** A well-done point, with its excerpt. */
export const WellDoneSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  excerpt: z.array(ReviewExcerptLineSchema),
  why: z.string(),
});
export type WellDone = z.infer<typeof WellDoneSchema>;

/** The review itself, once the self-assessment is done. */
export const PeriodReviewBodySchema = z.object({
  /** The answer, in big, at the top. */
  answer: z.string(),
  comparisons: z.array(SelfComparisonSchema),
  wellDone: z.array(WellDoneSchema),
  redLines: z.array(RedLineSchema),
  axes: z.array(ReviewAxisSchema),
  objectives: z.array(ReviewObjectiveSchema),
  /** The rest of the period's points, in a line each. */
  annex: z.array(z.string()),
  benchmarks: ChatterBenchmarksSchema,
  previousBenchmarks: ChatterBenchmarksSchema.nullable(),
  /** What the last review asked: its objectives as they stand, and his sentences. */
  last: z.object({ objectives: z.array(ReviewObjectiveSchema), takeaways: z.array(z.string()) }).nullable(),
});
export type PeriodReviewBody = z.infer<typeof PeriodReviewBodySchema>;

/**
 * One period's « Mon bilan », for one creator. `self_eval`: the review stays hidden until he scored each question;
 * `ready`: the review; `midway`: the point halfway to the next review, on his objectives and sentences.
 */
export const MyPeriodReviewSchema = z.object({
  id: PeriodReviewIdSchema,
  creatorId: CreatorIdSchema,
  creatorName: z.string(),
  from: z.iso.date(),
  to: z.iso.date(),
  nextPointOn: z.iso.date().nullable(),
  nextReviewOn: z.iso.date().nullable(),
  /** The manager the file goes to when a red line repeats; a name from the server, never written here. */
  managerName: z.string().nullable(),
  questions: z.array(SelfQuestionSchema).max(SELF_QUESTIONS_MAX),
  answers: z.array(SelfAnswerSchema).nullable(),
  takeawayCount: z.number().int().min(1).max(TAKEAWAYS_MAX),
  takeaways: z.array(z.string()).nullable(),
  review: PeriodReviewBodySchema.nullable(),
});
export type MyPeriodReview = z.infer<typeof MyPeriodReviewSchema>;

/** His reviews, the latest first; none before the first one. */
export const MyPeriodReviewsSchema = z.object({ reviews: z.array(MyPeriodReviewSchema) });
export type MyPeriodReviews = z.infer<typeof MyPeriodReviewsSchema>;

export const PeriodReviewParamsSchema = z.object({ reviewId: PeriodReviewIdSchema });
export const SelfAnswersBodySchema = z.object({
  answers: z.array(SelfAnswerSchema).min(1).max(SELF_QUESTIONS_MAX),
});
export type SelfAnswersBody = z.infer<typeof SelfAnswersBodySchema>;
export const TakeawaysBodySchema = z.object({
  takeaways: z.array(z.string().trim().min(1).max(TAKEAWAY_MAX)).min(1).max(TAKEAWAYS_MAX),
});
export type TakeawaysBody = z.infer<typeof TakeawaysBodySchema>;

/** Where a review stands for him. */
export function periodReviewStage(review: MyPeriodReview, today: string): 'self_eval' | 'ready' | 'midway' {
  if (review.answers === null) return 'self_eval';
  if (review.takeaways !== null && review.nextPointOn !== null && today >= review.nextPointOn)
    return 'midway';
  return 'ready';
}

/** Whether an objective is reached. */
export function objectiveReached(objective: ReviewObjective): boolean {
  if (objective.now === null) return false;
  return objective.aim === 'more' ? objective.now >= objective.target : objective.now <= objective.target;
}

/** How far an objective went from its start toward its target, from 0 to 1; null without a figure yet. */
export function objectiveProgress(objective: ReviewObjective): number | null {
  if (objective.now === null) return null;
  const span = objective.target - objective.from;
  if (span === 0) return objective.now === objective.target ? 1 : 0;
  const share = (objective.now - objective.from) / span;
  return Math.min(1, Math.max(0, share));
}

/**
 * Error codes of « Mon bilan » of a period: `period_review_not_found` 404, a review that is not his or does not exist;
 * `period_review_answers_invalid` 400, scores that do not answer each question once; `period_review_answers_conflict`
 * 409, scores given twice; `period_review_takeaways_invalid` 400, sentences before the scores or not as many as asked.
 */
export const PERIOD_REVIEW_ERROR_CODES = [
  'period_review_not_found',
  'period_review_answers_invalid',
  'period_review_answers_conflict',
  'period_review_takeaways_invalid',
] as const;
