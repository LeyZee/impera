import { createScreenUsageModule, type ScreenUsageModule } from '../modules/screen-usage';

import type { Routes, Shared } from './shared';

/** What the owner opens (ADR 0200): a leaf. */
export function wireScreenUsage(shared: Shared): {
  readonly module: ScreenUsageModule;
  readonly routes: readonly Routes[];
} {
  const module = createScreenUsageModule({ db: shared.db, requireRole: shared.requireRole });
  return { module, routes: [module.routes] };
}
