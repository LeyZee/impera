/** Public entry point of the `weekly-review` module (ADR 0194, the owner's weekly review). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createWeeklyReviewStore } from './infra/db/store';
import { createWeeklyReviewRoutes, type RequireRole } from './infra/http/routes';

export interface WeeklyReviewModule {
  readonly name: 'weekly-review';
  /** Mounted under `/v1`: `/weekly-review/settings` and `/weekly-review/priorities…`, the owner's alone. */
  readonly routes: FastifyPluginAsyncZod;
}

export interface WeeklyReviewDeps {
  /** Application role: everything here runs under the owner's member context (`withMember`). */
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createWeeklyReviewModule(deps: WeeklyReviewDeps): WeeklyReviewModule {
  return {
    name: 'weekly-review',
    routes: createWeeklyReviewRoutes(createWeeklyReviewStore(deps.db, deps.clock), deps.requireRole),
  };
}
