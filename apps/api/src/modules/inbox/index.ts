/** Public entry point of the `inbox` module (ADR 0188). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createDrizzleSnoozeStore } from './infra/db/store';
import { createInboxRoutes, type RequireRole } from './infra/http/routes';

export interface InboxModule {
  readonly name: 'inbox';
  /** Mounted under `/v1`: `/inbox/snoozes`, the lines the account put aside. */
  readonly routes: FastifyPluginAsyncZod;
}

export interface InboxDeps {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createInboxModule(deps: InboxDeps): InboxModule {
  return {
    name: 'inbox',
    routes: createInboxRoutes(createDrizzleSnoozeStore(deps.db), deps.requireRole, deps.clock),
  };
}
