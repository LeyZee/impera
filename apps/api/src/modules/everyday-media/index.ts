/** Public entry point of the `everyday-media` module (ADR 0203). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createDrizzleEverydayStore, type EverydayTurnStore, type FolderIn } from './infra/db/store';
import { createEverydayRoutes, type RequireRole } from './infra/http/routes';

export interface EverydayMediaModule {
  readonly name: 'everyday-media';
  /** Mounted under `/v1`: her `/creator-space/everyday-subjects`, her team's `/creators/:creatorId/everyday-subjects`. */
  readonly routes: FastifyPluginAsyncZod;
  /** For the agent's turn, in its own transaction: her subjects, and what a fan spoke of. */
  readonly turn: EverydayTurnStore;
}

export function createEverydayMediaModule(deps: {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Her folder by subject, from the module that owns her drops. */
  readonly folderIn: FolderIn;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}): EverydayMediaModule {
  const store = createDrizzleEverydayStore(deps.db, deps.folderIn);
  return {
    name: 'everyday-media',
    routes: createEverydayRoutes(store, deps.requireRole, deps.clock ?? (() => new Date())),
    turn: store.turn,
  };
}
