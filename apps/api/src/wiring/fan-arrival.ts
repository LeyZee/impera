import { createFanArrivalModule, type FanArrivalModule } from '../modules/fan-arrival';

import type { Routes, Shared } from './shared';

/** What a new subscriber receives and how many write back (Charles, 24/12/2026). A leaf. */
export function wireFanArrival(shared: Shared): {
  readonly module: FanArrivalModule;
  readonly routes: readonly Routes[];
} {
  const module = createFanArrivalModule({ db: shared.db, requireRole: shared.requireRole });
  return { module, routes: [module.routes] };
}
