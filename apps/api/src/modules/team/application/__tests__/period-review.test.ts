import {
  CreatorIdSchema,
  newId,
  PeriodReviewIdSchema,
  UserIdSchema,
  type MyPeriodReview,
} from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  answersEachQuestion,
  createPeriodReviewService,
  NO_PERIOD_REVIEWS,
  type PeriodReviewSource,
} from '../period-review';

/** Invented people and words only (ADR 0010). */
const chatter = newId(UserIdSchema);
const reviewId = newId(PeriodReviewIdSchema);
const q1 = '00000000-0000-4000-8000-000000000001';
const q2 = '00000000-0000-4000-8000-000000000002';

const pending: MyPeriodReview = {
  id: reviewId,
  creatorId: newId(CreatorIdSchema),
  creatorName: 'Nora (démo)',
  from: '2026-12-07',
  to: '2026-12-13',
  nextPointOn: '2026-12-17',
  nextReviewOn: '2026-12-21',
  managerName: null,
  questions: [
    { id: q1, text: 'Question inventée une', low: 'Pas du tout', high: 'Tout à fait' },
    { id: q2, text: 'Question inventée deux', low: 'Pas du tout', high: 'Tout à fait' },
  ],
  answers: null,
  takeawayCount: 2,
  takeaways: null,
  review: null,
};

function sourceWith(review: MyPeriodReview | null): {
  source: PeriodReviewSource;
  saveAnswers: ReturnType<typeof vi.fn>;
  saveTakeaways: ReturnType<typeof vi.fn>;
} {
  const saveAnswers = vi.fn(() => Promise.resolve());
  const saveTakeaways = vi.fn(() => Promise.resolve());
  return {
    source: {
      reviewsOf: () => Promise.resolve(review === null ? [] : [review]),
      reviewOf: () => Promise.resolve(review),
      saveAnswers,
      saveTakeaways,
    },
    saveAnswers,
    saveTakeaways,
  };
}

describe('« Mon bilan » of a period before lots 3 to 6', () => {
  it('has no review, and refuses a score or a sentence on one', async () => {
    const service = createPeriodReviewService(NO_PERIOD_REVIEWS);
    await expect(service.myReviews(chatter)).resolves.toEqual({ reviews: [] });
    await expect(
      service.answer(chatter, reviewId, { answers: [{ questionId: q1, score: 3 }] }),
    ).rejects.toMatchObject({
      code: 'period_review_not_found',
    });
    await expect(service.keep(chatter, reviewId, { takeaways: ['Une phrase'] })).rejects.toMatchObject({
      code: 'period_review_not_found',
    });
  });
});

describe('the self-assessment', () => {
  it('saves one score per question, once', async () => {
    const source = sourceWith(pending);
    const answers = [
      { questionId: q1, score: 4 },
      { questionId: q2, score: 2 },
    ];
    await createPeriodReviewService(source.source).answer(chatter, reviewId, { answers });
    expect(source.saveAnswers).toHaveBeenCalledWith(chatter, reviewId, answers);
  });

  it('refuses a missing, doubled or foreign question, and scores given twice', async () => {
    const source = sourceWith(pending);
    const service = createPeriodReviewService(source.source);
    const missing = [{ questionId: q1, score: 4 }];
    const doubled = [
      { questionId: q1, score: 4 },
      { questionId: q1, score: 2 },
    ];
    const foreign = [
      { questionId: q1, score: 4 },
      { questionId: '00000000-0000-4000-8000-000000000009', score: 2 },
    ];
    for (const answers of [missing, doubled, foreign]) {
      await expect(service.answer(chatter, reviewId, { answers })).rejects.toMatchObject({
        code: 'period_review_answers_invalid',
      });
    }
    const done = sourceWith({
      ...pending,
      answers: [
        { questionId: q1, score: 1 },
        { questionId: q2, score: 1 },
      ],
    });
    await expect(
      createPeriodReviewService(done.source).answer(chatter, reviewId, {
        answers: [
          { questionId: q1, score: 4 },
          { questionId: q2, score: 2 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'period_review_answers_conflict' });
    expect(source.saveAnswers).not.toHaveBeenCalled();
  });

  it('never takes a review without a question as answered', () => {
    expect(answersEachQuestion({ ...pending, questions: [] }, [])).toBe(false);
  });
});

describe('what he keeps', () => {
  const answered = {
    ...pending,
    answers: [
      { questionId: q1, score: 4 },
      { questionId: q2, score: 2 },
    ],
  };

  it('saves as many sentences as the review asks, after the scores', async () => {
    const source = sourceWith(answered);
    await createPeriodReviewService(source.source).keep(chatter, reviewId, { takeaways: ['Une', 'Deux'] });
    expect(source.saveTakeaways).toHaveBeenCalledWith(chatter, reviewId, ['Une', 'Deux']);
  });

  it('refuses sentences before the scores, twice, or not as many as asked', async () => {
    const cases: [MyPeriodReview, string[]][] = [
      [pending, ['Une', 'Deux']],
      [{ ...answered, takeaways: ['Déjà', 'Écrit'] }, ['Une', 'Deux']],
      [answered, ['Une seule']],
    ];
    for (const [review, takeaways] of cases) {
      await expect(
        createPeriodReviewService(sourceWith(review).source).keep(chatter, reviewId, { takeaways }),
      ).rejects.toMatchObject({
        code: 'period_review_takeaways_invalid',
      });
    }
  });
});
