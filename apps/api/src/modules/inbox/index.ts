/** Public entry point of the `inbox` module (ADR 0188). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { InboxSources } from './domain/ports';
import { createDrizzleSnoozeStore } from './infra/db/store';
import { createInboxRoutes, type RequireRole } from './infra/http/routes';

export type { InboxSources } from './domain/ports';

export interface InboxModule {
  readonly name: 'inbox';
  /** Mounted under `/v1`: `/inbox`, the reader's lines (lot 2), and `/inbox/snoozes`, the lines put aside. */
  readonly routes: FastifyPluginAsyncZod;
}

export interface InboxDeps {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** What the lines are read from, in the other modules. */
  readonly sources: InboxSources;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createInboxModule(deps: InboxDeps): InboxModule {
  return {
    name: 'inbox',
    routes: createInboxRoutes(createDrizzleSnoozeStore(deps.db), deps.sources, deps.requireRole, deps.clock),
  };
}
