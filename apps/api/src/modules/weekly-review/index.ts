/** Public entry point of the `weekly-review` module (ADR 0194, the owner's weekly review). Other modules import this file only. */
import type { PushMessage } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { WeeklyReviewSources } from './application/compute';
import { runWeeklyReview, type WeeklyReviewRun } from './application/job';
import { WEEK_READY_MESSAGE, weekReadyKey } from './domain/announce';
import { createWeeklyReviewArchive } from './infra/db/reviews';
import { createWeeklyReviewStore } from './infra/db/store';
import { createWeeklyReviewRoutes, type RequireRole } from './infra/http/routes';

export interface WeeklyReviewModule {
  readonly name: 'weekly-review';
  /**
   * Mounted under `/v1`: `/weekly-review/settings`, `/weekly-review/priorities…` and `/weekly-review/weeks…`, the
   * owner's alone.
   */
  readonly routes: FastifyPluginAsyncZod;
  readonly jobs: {
    /** `weekly_review.compute`, each hour: the week just over frozen once Monday's hour has come (ADR 0194 § 1). */
    compute(now: Date, log: (part: string, error: unknown) => void): Promise<WeeklyReviewRun>;
  };
}

export interface WeeklyReviewDeps {
  /** Application role: everything here runs under an owner's member context (`withMember`). */
  readonly db: Database;
  /** Owner role: who the owners are, for the job alone. */
  readonly adminDb: Database;
  readonly requireRole: RequireRole;
  /** The other modules' reads, through their `index.ts` (ADR 0194 § 4, item 2). */
  readonly sources: WeeklyReviewSources;
  readonly agencyTimeZone: () => Promise<string>;
  /** Tells every owner that a week is ready (`notifications`, ADR 0176); `null` while push is off. */
  readonly announce:
    | ((notice: { readonly objectKey: string; readonly message: PushMessage }, at: Date) => Promise<number>)
    | null;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createWeeklyReviewModule(deps: WeeklyReviewDeps): WeeklyReviewModule {
  const store = createWeeklyReviewStore(deps.db, deps.clock);
  const archive = createWeeklyReviewArchive(deps.db, deps.adminDb);
  const { announce } = deps;
  return {
    name: 'weekly-review',
    routes: createWeeklyReviewRoutes(store, archive, deps.requireRole),
    jobs: {
      compute: (now, log) =>
        runWeeklyReview(
          {
            archive,
            settingsOf: (userId) => store.settings(userId),
            sources: deps.sources,
            agencyTimeZone: deps.agencyTimeZone,
            announce:
              announce === null
                ? null
                : (monday, at) =>
                    announce({ objectKey: weekReadyKey(monday), message: WEEK_READY_MESSAGE }, at),
          },
          now,
          log,
        ),
    },
  };
}
