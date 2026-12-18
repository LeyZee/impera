import type {
  MyPeriodReview,
  PeriodReviewId,
  SelfAnswersBody,
  TakeawaysBody,
  UserId,
} from '@impera/contracts';

import {
  PeriodReviewAnswersConflict,
  PeriodReviewAnswersInvalid,
  PeriodReviewNotFound,
  PeriodReviewTakeawaysInvalid,
} from '../domain/errors';

/**
 * Where « Mon bilan » of a period comes from (ADR 0170 §§ 41 to 46): the review the agent read and the owner let
 * through, the benchmarks, the owner's questions. Until the review of a period exists (lots 3, 5 and 6 of the plan),
 * the source has none, and the screen says when the first one comes.
 */
export interface PeriodReviewSource {
  /** His reviews, the latest first, each as he may see it: the review stays out until he scored each question. */
  reviewsOf(userId: UserId): Promise<readonly MyPeriodReview[]>;
  /** One of his reviews, or null when it is not his or does not exist. */
  reviewOf(userId: UserId, reviewId: PeriodReviewId): Promise<MyPeriodReview | null>;
  saveAnswers(userId: UserId, reviewId: PeriodReviewId, answers: SelfAnswersBody['answers']): Promise<void>;
  saveTakeaways(userId: UserId, reviewId: PeriodReviewId, takeaways: readonly string[]): Promise<void>;
}

/** Until a period is reviewed: none. */
export const NO_PERIOD_REVIEWS: PeriodReviewSource = {
  reviewsOf: () => Promise.resolve([]),
  reviewOf: () => Promise.resolve(null),
  saveAnswers: () => Promise.reject(new PeriodReviewNotFound()),
  saveTakeaways: () => Promise.reject(new PeriodReviewNotFound()),
};

/** Whether the scores answer each question exactly once. */
export function answersEachQuestion(review: MyPeriodReview, answers: SelfAnswersBody['answers']): boolean {
  const asked = new Set(review.questions.map((q) => q.id));
  const given = new Set(answers.map((a) => a.questionId));
  return (
    asked.size > 0 &&
    answers.length === asked.size &&
    given.size === asked.size &&
    [...given].every((id) => asked.has(id))
  );
}

export interface PeriodReviewService {
  myReviews(userId: UserId): Promise<{ reviews: MyPeriodReview[] }>;
  answer(userId: UserId, reviewId: PeriodReviewId, body: SelfAnswersBody): Promise<MyPeriodReview>;
  keep(userId: UserId, reviewId: PeriodReviewId, body: TakeawaysBody): Promise<MyPeriodReview>;
}

export function createPeriodReviewService(source: PeriodReviewSource): PeriodReviewService {
  async function mine(userId: UserId, reviewId: PeriodReviewId): Promise<MyPeriodReview> {
    const review = await source.reviewOf(userId, reviewId);
    if (review === null) throw new PeriodReviewNotFound();
    return review;
  }
  return {
    async myReviews(userId) {
      return { reviews: [...(await source.reviewsOf(userId))] };
    },
    async answer(userId, reviewId, body) {
      const review = await mine(userId, reviewId);
      if (review.answers !== null) throw new PeriodReviewAnswersConflict();
      if (!answersEachQuestion(review, body.answers)) throw new PeriodReviewAnswersInvalid();
      await source.saveAnswers(userId, reviewId, body.answers);
      return mine(userId, reviewId);
    },
    async keep(userId, reviewId, body) {
      const review = await mine(userId, reviewId);
      const valid =
        review.answers !== null &&
        review.takeaways === null &&
        body.takeaways.length === review.takeawayCount;
      if (!valid) throw new PeriodReviewTakeawaysInvalid(review.takeawayCount);
      await source.saveTakeaways(userId, reviewId, body.takeaways);
      return mine(userId, reviewId);
    },
  };
}
