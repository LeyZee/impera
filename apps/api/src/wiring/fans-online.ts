import { createFansOnlineModule, type FansOnlineModule } from '../modules/fans-online';

import type { Routes, Shared } from './shared';

/** How many of her fans are online, by day and hour (« Ses fans en ligne », 26/12/2026). A leaf. */
export function wireFansOnline(
  shared: Shared,
  /** Tests only: the connectors' clock, which dates the counts. */
  clock?: () => Date,
): { readonly module: FansOnlineModule; readonly routes: readonly Routes[] } {
  const module = createFansOnlineModule({
    db: shared.db,
    requireRole: shared.requireRole,
    ...(clock !== undefined && { clock }),
  });
  return { module, routes: [module.routes] };
}
