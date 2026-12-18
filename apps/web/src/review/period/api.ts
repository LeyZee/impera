import {
  MyPeriodReviewSchema,
  MyPeriodReviewsSchema,
  type MyPeriodReview,
  type MyPeriodReviews,
  type PeriodReviewId,
  type SelfAnswer,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/** « Mon bilan » of a period as the screen reads it (ADR 0170 § 45): `/v1/team/review/periods`, parsed. */
export const PERIOD_REVIEWS_KEY = ['team', 'review', 'periods'] as const;
const URL = '/v1/team/review/periods';

export function useMyPeriodReviews(): UseQueryResult<MyPeriodReviews> {
  return useQuery({
    queryKey: PERIOD_REVIEWS_KEY,
    queryFn: async () => {
      const response = await fetch(URL, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET ${URL}: ${String(response.status)}`);
      return MyPeriodReviewsSchema.parse(await response.json());
    },
  });
}

async function post(url: string, body: unknown): Promise<MyPeriodReview> {
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url}: ${String(response.status)}`);
  return MyPeriodReviewSchema.parse(await response.json());
}

/** His scores, before the review opens. */
export const sendAnswers = (
  reviewId: PeriodReviewId,
  answers: readonly SelfAnswer[],
): Promise<MyPeriodReview> => post(`${URL}/${reviewId}/answers`, { answers });

/** His sentences, after reading it. */
export const sendTakeaways = (
  reviewId: PeriodReviewId,
  takeaways: readonly string[],
): Promise<MyPeriodReview> => post(`${URL}/${reviewId}/takeaways`, { takeaways });
