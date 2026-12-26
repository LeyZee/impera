/** Public entry point of the `fan-arrival` module (Charles, 24/12/2026). Other modules import this file only. */
import type { CreatorId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createWelcome } from './application/welcome';
import type { WelcomeAtOf } from './domain/ports';
import { createDrizzleArrivalStore } from './infra/db/store';
import { createDrizzleWelcomeStore } from './infra/db/welcome-store';
import { createArrivalRoutes, type RequireRole } from './infra/http/routes';

/** Her welcome messages at the platform, given by the composition root (ADR 0214). */
export type { WelcomeAtOf } from './domain/ports';

export interface FanArrivalModule {
  readonly name: 'fan-arrival';
  /** Mounted under `/v1`: `/creators/:creatorId/arrival` and its `/texts`, `/welcome` and `/media`, `/creator-space/arrival`. */
  readonly routes: FastifyPluginAsyncZod;
  readonly reads: {
    /** Her welcome's texts read in the platform or said pasted there, the latest first; read by the poll, which checks nobody. */
    welcomeTexts(creatorId: CreatorId): Promise<readonly string[]>;
  };
}

export interface FanArrivalDeps {
  readonly db: Database;
  readonly requireRole: RequireRole;
  /** Her welcome at the platform; absent while the server writes nothing there (`REVEAL_WELCOME_WRITES`). */
  readonly welcomeAt?: WelcomeAtOf | null;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createFanArrivalModule(deps: FanArrivalDeps): FanArrivalModule {
  const store = createDrizzleArrivalStore(deps.db);
  const welcome = createWelcome({
    store: createDrizzleWelcomeStore(deps.db),
    at: deps.welcomeAt ?? null,
    clock: deps.clock ?? (() => new Date()),
  });
  return {
    name: 'fan-arrival',
    routes: createArrivalRoutes(store, welcome, deps.requireRole, deps.clock),
    reads: { welcomeTexts: (creatorId) => store.welcomeTexts(creatorId) },
  };
}
