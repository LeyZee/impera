/** Public entry point of the `fan-arrival` module (Charles, 24/12/2026). Other modules import this file only. */
import type { CreatorId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createDrizzleArrivalStore } from './infra/db/store';
import { createArrivalRoutes, type RequireRole } from './infra/http/routes';

export interface FanArrivalModule {
  readonly name: 'fan-arrival';
  /** Mounted under `/v1`: `/creators/:creatorId/arrival` and its `/texts`, `/creator-space/arrival`. */
  readonly routes: FastifyPluginAsyncZod;
  readonly reads: {
    /** Her welcome's texts said pasted in the platform, the latest first; read by the poll, which checks nobody. */
    welcomeTexts(creatorId: CreatorId): Promise<readonly string[]>;
  };
}

export interface FanArrivalDeps {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createFanArrivalModule(deps: FanArrivalDeps): FanArrivalModule {
  const store = createDrizzleArrivalStore(deps.db);
  return {
    name: 'fan-arrival',
    routes: createArrivalRoutes(store, deps.requireRole, deps.clock),
    reads: { welcomeTexts: (creatorId) => store.welcomeTexts(creatorId) },
  };
}
