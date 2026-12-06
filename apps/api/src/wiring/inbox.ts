import { createInboxModule, type InboxModule } from '../modules/inbox';

import type { Routes, Shared } from './shared';

/** « À toi » (ADR 0188), lot 1: the lines each account put aside. A leaf. */
export function wireInbox(shared: Shared): {
  readonly module: InboxModule;
  readonly routes: readonly Routes[];
} {
  const module = createInboxModule({ db: shared.db, requireRole: shared.requireRole });
  return { module, routes: [module.routes] };
}
