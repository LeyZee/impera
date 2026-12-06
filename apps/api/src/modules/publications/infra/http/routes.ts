import {
  PublicationsTodaySchema,
  PublicationsWeekQuerySchema,
  PublicationsWeekSchema,
  type UserRole,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { publicationsToday, publicationsWeek, type PublicationsDeps } from '../../application/publications';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

export interface PublicationsRoutesDeps extends PublicationsDeps {
  readonly requireRole: RequireRole;
  readonly clock?: () => Date;
}

/**
 * Publications (ADR 0181), the owner's: `GET /v1/publications` (À faire) and `GET /v1/publications/week?week=`
 * (Semaine). Reads only: a gesture on a publication goes to its network's own route, named by its `source`.
 */
export function createPublicationsRoutes(deps: PublicationsRoutesDeps): FastifyPluginAsyncZod {
  const clock = deps.clock ?? (() => new Date());
  return (app) => {
    const owner = { preValidation: deps.requireRole('owner') };
    app.get('/publications', { ...owner, schema: { response: { 200: PublicationsTodaySchema } } }, () =>
      publicationsToday(deps, clock()),
    );
    app.get(
      '/publications/week',
      {
        ...owner,
        schema: { querystring: PublicationsWeekQuerySchema, response: { 200: PublicationsWeekSchema } },
      },
      (request) => publicationsWeek(deps, request.query.week),
    );
    return Promise.resolve();
  };
}
