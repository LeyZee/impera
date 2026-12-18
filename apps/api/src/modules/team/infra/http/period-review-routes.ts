import {
  DomainError,
  MyPeriodReviewSchema,
  MyPeriodReviewsSchema,
  PeriodReviewParamsSchema,
  SelfAnswersBodySchema,
  TakeawaysBodySchema,
  UserIdSchema,
  type UserId,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { PeriodReviewService } from '../../application/period-review';

import type { RequireRole } from './routes';

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

/**
 * `/v1/team/review/periods` (ADR 0170 § 45): « Mon bilan » of a period, read by the member himself, his scores before
 * the review and his sentences after it. Nobody else reads or writes here.
 */
export function createPeriodReviewRoutes(
  reviews: PeriodReviewService,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  const member = requireRole('operator');
  return (app) => {
    app.get(
      '/team/review/periods',
      { preValidation: member, schema: { response: { 200: MyPeriodReviewsSchema } } },
      async (request) => reviews.myReviews(userOf(request)),
    );

    app.post(
      '/team/review/periods/:reviewId/answers',
      {
        preValidation: member,
        schema: {
          params: PeriodReviewParamsSchema,
          body: SelfAnswersBodySchema,
          response: { 200: MyPeriodReviewSchema },
        },
      },
      async (request) => reviews.answer(userOf(request), request.params.reviewId, request.body),
    );

    app.post(
      '/team/review/periods/:reviewId/takeaways',
      {
        preValidation: member,
        schema: {
          params: PeriodReviewParamsSchema,
          body: TakeawaysBodySchema,
          response: { 200: MyPeriodReviewSchema },
        },
      },
      async (request) => reviews.keep(userOf(request), request.params.reviewId, request.body),
    );
    return Promise.resolve();
  };
}
