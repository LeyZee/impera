/** Public entry point of the `morning-brief` module (ADR 0202, « Ton point du matin »). Other modules import this file only. */
import type { NotificationRequest } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import {
  announceCreatorMornings,
  type CreatorMorningRun,
  type CreatorMorningSources,
} from './application/creator';
import { announceMorningBrief, type AnnounceBrief, type MorningBriefRun } from './application/job';
import type { MorningBriefSources } from './application/read';
import { createCreatorMorningStore } from './infra/db/creator-store';
import { createMorningBriefStore } from './infra/db/store';
import { createCreatorMorningRoutes } from './infra/http/creator-routes';
import { createMorningBriefRoutes, type RequireRole } from './infra/http/routes';

export interface MorningBriefModule {
  readonly name: 'morning-brief';
  /** Mounted under `/v1`: `/morning-brief`, its `seen` and its `settings`, the owner's alone. */
  readonly routes: FastifyPluginAsyncZod;
  /** Mounted under `/v1`: `/creator-space/morning`, its `seen` and its `settings`, each creator's own (« Ton matin »). */
  readonly creatorRoutes: FastifyPluginAsyncZod;
  readonly jobs: {
    /** `morning_brief.announce`, each hour: the notice of the morning, once per owner who turned it on. */
    announce(now: Date): Promise<MorningBriefRun>;
    /** `morning_brief.announce_creators`, each hour: her morning to each creator whose own hour has come. */
    announceCreators(now: Date): Promise<CreatorMorningRun>;
  };
}

export interface MorningBriefDeps {
  /** Application role: everything here runs under the account's member context (`withMember`). */
  readonly db: Database;
  /** Owner role: which accounts are creators', for the hourly job; nothing of theirs is read with it. */
  readonly adminDb: Database;
  readonly requireRole: RequireRole;
  readonly sources: MorningBriefSources;
  /** The zone the sales' days are counted in, the platforms': yesterday is the same day as on the Dashboard. */
  readonly timeZone: string;
  /** Tells the owners (`alerts.createOwnersNotify`); `null` while push is off. */
  readonly announce: AnnounceBrief | null;
  readonly creator: {
    readonly sources: Omit<CreatorMorningSources, 'feeds'>;
    /** Asks for one account's notification (`notifications.notify`); `null` while push is off. */
    readonly notify: ((request: NotificationRequest, at: Date) => Promise<unknown>) | null;
    readonly onFailure: (error: unknown) => void;
  };
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createMorningBriefModule(deps: MorningBriefDeps): MorningBriefModule {
  const store = createMorningBriefStore(deps.db);
  const clock = deps.clock ?? (() => new Date());
  const creator = {
    store: createCreatorMorningStore(deps.db, deps.adminDb),
    sources: { feeds: deps.sources.feeds, ...deps.creator.sources },
    timeZone: deps.timeZone,
  };
  return {
    name: 'morning-brief',
    routes: createMorningBriefRoutes({ ...deps, store, clock }),
    creatorRoutes: createCreatorMorningRoutes({ ...creator, requireRole: deps.requireRole, clock }),
    jobs: {
      announce: (now) => announceMorningBrief({ ...deps, store }, now),
      announceCreators: (now) =>
        announceCreatorMornings(
          { ...creator, notify: deps.creator.notify, onFailure: deps.creator.onFailure },
          now,
        ),
    },
  };
}
