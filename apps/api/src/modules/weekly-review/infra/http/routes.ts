import {
  DomainError,
  OwnerPrioritiesParamsSchema,
  OwnerPrioritiesQuerySchema,
  OwnerPrioritiesSchema,
  OwnerPriorityOutcomeParamsSchema,
  OwnerReviewSettingsReadSchema,
  OwnerReviewSettingsSchema,
  PutOwnerPrioritiesBodySchema,
  PutOwnerPriorityOutcomeBodySchema,
  type UserRole,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { WeeklyReviewStore } from '../db/store';

export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

/** The signed-in owner (`requireRole('owner')` ran before). */
function ownerOf(request: FastifyRequest): string {
  const { user } = request;
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user.id;
}

/**
 * `/v1/weekly-review/…` (ADR 0194): his settings for the review, and his priorities of a week, the owner's alone. A
 * manager, a chatter and a creator's account are refused before any read.
 */
export function createWeeklyReviewRoutes(
  store: WeeklyReviewStore,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  return (app) => {
    const owner = requireRole('owner');

    app.get(
      '/weekly-review/settings',
      { preValidation: owner, schema: { response: { 200: OwnerReviewSettingsReadSchema } } },
      async (request) => ({ settings: await store.settings(ownerOf(request)) }),
    );

    app.put(
      '/weekly-review/settings',
      {
        preValidation: owner,
        schema: { body: OwnerReviewSettingsSchema, response: { 200: OwnerReviewSettingsSchema } },
      },
      async (request) => store.saveSettings(ownerOf(request), request.body, request.ip),
    );

    app.get(
      '/weekly-review/priorities',
      {
        preValidation: owner,
        schema: { querystring: OwnerPrioritiesQuerySchema, response: { 200: OwnerPrioritiesSchema } },
      },
      async (request) => store.priorities(ownerOf(request), request.query.week),
    );

    app.put(
      '/weekly-review/priorities/:week',
      {
        preValidation: owner,
        schema: {
          params: OwnerPrioritiesParamsSchema,
          body: PutOwnerPrioritiesBodySchema,
          response: { 200: OwnerPrioritiesSchema },
        },
      },
      async (request) => store.savePriorities(ownerOf(request), request.params.week, request.body),
    );

    app.put(
      '/weekly-review/priorities/:week/:id/outcome',
      {
        preValidation: owner,
        schema: {
          params: OwnerPriorityOutcomeParamsSchema,
          body: PutOwnerPriorityOutcomeBodySchema,
          response: { 200: OwnerPrioritiesSchema },
        },
      },
      async (request) =>
        store.answer(ownerOf(request), request.params.week, request.params.id, request.body.outcome),
    );
    return Promise.resolve();
  };
}
