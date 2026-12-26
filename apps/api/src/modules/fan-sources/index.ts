/** Public entry point of the `fan-sources` module (ADR 0206, « D'où viennent les fans »). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { VisibilityOf } from './domain/read';
import { createFanSourcesStore, type FanSourceReads } from './infra/db/store';
import { createFanSourcesRoutes, type ChannelArrivals, type RequireRole } from './infra/http/routes';

export interface FanSourcesModule {
  readonly name: 'fan-sources';
  /** Mounted under `/v1`: `/creators/:creatorId/fan-sources…`, the owner's alone. */
  readonly routes: FastifyPluginAsyncZod;
}

export interface FanSourcesDeps {
  /** Application role: everything here runs as the owner in the creator (`withTenantMember`). */
  readonly db: Database;
  readonly requireRole: RequireRole;
  readonly reads: FanSourceReads;
  /** The zone the platform counts its days in. */
  readonly timeZone: string;
  /** Her Telegram channel's count, read outside the owner's transaction: its tables are the agency's (ADR 0206 § 9). */
  readonly channelArrivals: ChannelArrivals;
  /** What the platform gives for the fans she brings; null where it has no such rule. */
  readonly visibility: VisibilityOf | null;
}

export function createFanSourcesModule(deps: FanSourcesDeps): FanSourcesModule {
  return {
    name: 'fan-sources',
    routes: createFanSourcesRoutes({
      ...deps,
      asOwner: createFanSourcesStore(deps.db, deps.reads),
      clock: () => new Date(),
    }),
  };
}
