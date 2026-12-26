/** Public entry point of the `fan-arrival` module (Charles, 24/12/2026). Other modules import this file only. */
import type { CreatorId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createWelcome } from './application/welcome';
import type { SubscriberStore, WelcomeAtOf } from './domain/ports';
import { createDrizzleArrivalStore } from './infra/db/store';
import { createDrizzleSubscriberStore } from './infra/db/subscriber-store';
import { createDrizzleWelcomeStore } from './infra/db/welcome-store';
import { createArrivalRoutes, type RequireRole } from './infra/http/routes';
import { createSilentRoutes } from './infra/http/silent-routes';

/** Her welcome messages at the platform, given by the composition root (ADR 0214). */
export type { WelcomeAtOf } from './domain/ports';

export interface FanArrivalModule {
  readonly name: 'fan-arrival';
  /** Mounted under `/v1`: `/creators/:creatorId/arrival` and its `/texts`, `/welcome` and `/media`, `/creator-space/arrival`. */
  readonly routes: FastifyPluginAsyncZod;
  /** `/fans/silent`; the creators the owner reads are asked at each call. */
  silentRoutes(allCreatorIds: () => Promise<readonly CreatorId[]>): FastifyPluginAsyncZod;
  /** Who is subscribed to her now, read by `connectors` with the agency's key and kept here. */
  readonly subscribers: Pick<SubscriberStore, 'keep' | 'missed'>;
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
  const subscribers = createDrizzleSubscriberStore(deps.db);
  const clock = deps.clock ?? (() => new Date());
  const welcome = createWelcome({
    store: createDrizzleWelcomeStore(deps.db),
    at: deps.welcomeAt ?? null,
    clock,
  });
  return {
    name: 'fan-arrival',
    routes: createArrivalRoutes(store, welcome, deps.requireRole, deps.clock),
    silentRoutes: (allCreatorIds) => createSilentRoutes(subscribers, deps.requireRole, allCreatorIds, clock),
    subscribers,
    reads: { welcomeTexts: (creatorId) => store.welcomeTexts(creatorId) },
  };
}
