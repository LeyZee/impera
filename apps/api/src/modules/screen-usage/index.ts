/** Public entry point of the `screen-usage` module (ADR 0201). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createDrizzleScreenUsageStore } from './infra/db/store';
import { createScreenUsageRoutes, type RequireRole } from './infra/http/routes';

export interface ScreenUsageModule {
  readonly name: 'screen-usage';
  /** Mounted under `/v1`: `/screen-usage`, what the owner opens. */
  readonly routes: FastifyPluginAsyncZod;
}

export interface ScreenUsageDeps {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createScreenUsageModule(deps: ScreenUsageDeps): ScreenUsageModule {
  return {
    name: 'screen-usage',
    routes: createScreenUsageRoutes(createDrizzleScreenUsageStore(deps.db), deps.requireRole, deps.clock),
  };
}
