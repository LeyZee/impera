/** Public entry point of the `publications` module (ADR 0181, the Publications screen). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { PublicationsSource } from './domain/ports';
import { createPublishingCreators } from './infra/db/creators';
import { createPublicationsRoutes, type RequireRole } from './infra/http/routes';

export type { PublicationsSource, SourcedPublication } from './domain/ports';

export interface PublicationsModule {
  readonly name: 'publications';
  /** Mounted under `/v1`: the owner's `/publications` and `/publications/week`. */
  readonly routes: FastifyPluginAsyncZod;
}

export interface PublicationsModuleDeps {
  /** Owner role: the creators' names and zones. */
  readonly adminDb: Database;
  /** Each network whose publishing is wired, plugged by the composition root (`wiring/publications.ts`). */
  readonly sources: readonly PublicationsSource[];
  readonly requireRole: RequireRole;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createPublicationsModule(deps: PublicationsModuleDeps): PublicationsModule {
  return {
    name: 'publications',
    routes: createPublicationsRoutes({
      creators: createPublishingCreators(deps.adminDb),
      sources: deps.sources,
      requireRole: deps.requireRole,
      ...(deps.clock !== undefined && { clock: deps.clock }),
    }),
  };
}
