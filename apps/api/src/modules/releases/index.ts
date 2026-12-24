/** Public entry point of the `releases` module (ADR 0204, « Sortie »). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { ReleasePreparing } from './domain/ports';
import {
  createAgencyReleases,
  createHerReleases,
  createReleasePreparing,
  type MediaRefusal,
} from './infra/db/release-store';
import { createReleaseRoutes, type RequireRole } from './infra/http/routes';

export interface ReleasesModule {
  readonly name: 'releases';
  /** Mounted under `/v1`: the agency's `/releases` and `/creators/:creatorId/releases/…`, her `/creator-space/releases`. */
  readonly routes: FastifyPluginAsyncZod;
  /** The door of the code that prepares a release: one creator at a time, once per drop. */
  readonly preparing: ReleasePreparing;
}

export interface ReleasesDeps {
  /** Application role: her account, the agency's, and the code that prepares under its own name. */
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Why a media may not go out on Reveal: the drops' to say, plugged by the composition root. */
  readonly mediaRefusal: MediaRefusal;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createReleasesModule(deps: ReleasesDeps): ReleasesModule {
  return {
    name: 'releases',
    routes: createReleaseRoutes({
      agency: createAgencyReleases(deps.db, deps.mediaRefusal),
      hers: createHerReleases(deps.db),
      requireRole: deps.requireRole,
      clock: deps.clock ?? (() => new Date()),
    }),
    preparing: createReleasePreparing(deps.db),
  };
}
