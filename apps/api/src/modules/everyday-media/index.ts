/** Public entry point of the `everyday-media` module (ADR 0203). Other modules import this file only. */
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createEverydayPhotos, type EverydayPhotosReader, type FolderForFans } from './infra/db/photos';
import { createDrizzleEverydaySettings } from './infra/db/settings-store';
import { createDrizzleEverydayStore, type EverydayTurnStore, type FolderIn } from './infra/db/store';
import { createEverydayRoutes, type RequireRole } from './infra/http/routes';

export interface EverydayMediaModule {
  readonly name: 'everyday-media';
  /** Mounted under `/v1`: her `/creator-space/everyday-subjects`, her team's `/creators/:creatorId/everyday-subjects`. */
  readonly routes: FastifyPluginAsyncZod;
  /** For the agent's turn, in its own transaction: her subjects, and what a fan spoke of. */
  readonly turn: EverydayTurnStore;
  /** What Lyah may send of her folder, by the owner's settings (ADR 0203 § 9). */
  readonly photos: EverydayPhotosReader;
}

export function createEverydayMediaModule(deps: {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Her folder by subject, from the module that owns her drops. */
  readonly folderIn: FolderIn;
  /** The same for one fan, with the file of a medium that leaves. */
  readonly folder: FolderForFans;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}): EverydayMediaModule {
  const store = createDrizzleEverydayStore(deps.db, deps.folderIn);
  return {
    name: 'everyday-media',
    routes: createEverydayRoutes(
      store,
      createDrizzleEverydaySettings(deps.db),
      deps.requireRole,
      deps.clock ?? (() => new Date()),
    ),
    turn: store.turn,
    photos: createEverydayPhotos(deps.db, deps.folder),
  };
}
