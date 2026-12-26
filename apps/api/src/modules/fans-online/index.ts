/** Public entry point of the `fans-online` module (« Ses fans en ligne », Charles, 26/12/2026). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { OnlineCountStore } from './domain/ports';
import { createDrizzleFansOnlineStore } from './infra/db/store';
import { createFansOnlineRoutes, type RequireRole } from './infra/http/routes';

/** Its store is what `connectors` writes each count through, plugged by the composition root. */
export interface FansOnlineModule extends OnlineCountStore {
  readonly name: 'fans-online';
  /** Mounted under `/v1`: `/creators/:creatorId/fans-online`. */
  readonly routes: FastifyPluginAsyncZod;
}

export function createFansOnlineModule(deps: {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}): FansOnlineModule {
  const clock = deps.clock ?? (() => new Date());
  const store = createDrizzleFansOnlineStore(deps.db, clock);
  return {
    name: 'fans-online',
    routes: createFansOnlineRoutes(store, deps.requireRole, clock),
    keepOnlineCount: (account, quarter, online) => store.keepOnlineCount(account, quarter, online),
  };
}
