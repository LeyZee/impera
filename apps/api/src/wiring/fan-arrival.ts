import type { ConnectorsModule } from '../modules/connectors';
import { createFanArrivalModule, type FanArrivalModule } from '../modules/fan-arrival';

import type { Routes, Shared } from './shared';

/**
 * What a new subscriber receives and how many write back (Charles, 24/12/2026); her welcome messages at the platform
 * through the agency's key, held by `connectors` (ADR 0214), late bound: `connectors` reads her texts from here.
 */
export function wireFanArrival(
  shared: Shared,
  deps: { readonly welcomeOf: ConnectorsModule['welcomeOf'] },
): {
  readonly module: FanArrivalModule;
  readonly routes: readonly Routes[];
} {
  const module = createFanArrivalModule({
    db: shared.db,
    requireRole: shared.requireRole,
    welcomeAt: shared.config.REVEAL_WELCOME_WRITES === 'on' ? deps.welcomeOf : null,
  });
  return { module, routes: [module.routes] };
}
