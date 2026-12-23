/** Public entry point of the `morning-brief` module (ADR 0202, « Ton point du matin »). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { announceMorningBrief, type AnnounceBrief, type MorningBriefRun } from './application/job';
import type { MorningBriefSources } from './application/read';
import { createMorningBriefStore } from './infra/db/store';
import { createMorningBriefRoutes, type RequireRole } from './infra/http/routes';

export interface MorningBriefModule {
  readonly name: 'morning-brief';
  /** Mounted under `/v1`: `/morning-brief`, its `seen` and its `settings`, the owner's alone. */
  readonly routes: FastifyPluginAsyncZod;
  readonly jobs: {
    /** `morning_brief.announce`, each hour: the notice of the morning, once per owner who turned it on. */
    announce(now: Date): Promise<MorningBriefRun>;
  };
}

export interface MorningBriefDeps {
  /** Application role: everything here runs under the account's member context (`withMember`). */
  readonly db: Database;
  readonly requireRole: RequireRole;
  readonly sources: MorningBriefSources;
  /** The zone the sales' days are counted in, the platforms': yesterday is the same day as on the Dashboard. */
  readonly timeZone: string;
  /** Tells the owners (`alerts.createOwnersNotify`); `null` while push is off. */
  readonly announce: AnnounceBrief | null;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createMorningBriefModule(deps: MorningBriefDeps): MorningBriefModule {
  const store = createMorningBriefStore(deps.db);
  return {
    name: 'morning-brief',
    routes: createMorningBriefRoutes({ ...deps, store, clock: deps.clock ?? (() => new Date()) }),
    jobs: { announce: (now) => announceMorningBrief({ ...deps, store }, now) },
  };
}
