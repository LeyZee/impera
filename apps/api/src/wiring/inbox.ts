import { createInboxModule, type InboxModule, type InboxSources } from '../modules/inbox';

import type { Routes, Shared } from './shared';

/**
 * « À toi » (ADR 0188): the lines composed by the server (lot 2) and those each account put aside. A leaf: what it reads
 * from the other modules comes in `sources`.
 */
export function wireInbox(
  shared: Shared,
  sources: InboxSources,
): {
  readonly module: InboxModule;
  readonly routes: readonly Routes[];
} {
  const module = createInboxModule({ db: shared.db, requireRole: shared.requireRole, sources });
  return { module, routes: [module.routes] };
}
