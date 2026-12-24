import { everydayFolderIn, type ContentDropsModule } from '../modules/content-drops';
import { createEverydayMediaModule, type EverydayMediaModule } from '../modules/everyday-media';

import type { Routes, Shared } from './shared';

/** Her everyday subjects (ADR 0203): noted by the agent's turn, answered by her, read by her team. A leaf. */
export function wireEverydayMedia(
  shared: Shared,
  deps: {
    /** Her drops, wired after this module. */
    readonly drops: () => Pick<ContentDropsModule, 'everyday' | 'reserved'>;
  },
): {
  readonly module: EverydayMediaModule;
  readonly routes: readonly Routes[];
} {
  const module = createEverydayMediaModule({
    db: shared.db,
    requireRole: shared.requireRole,
    folderIn: everydayFolderIn,
    folder: {
      forFan: (ask) => deps.drops().everyday.forFan(ask),
      fileFor: (ask) => deps.drops().everyday.fileFor(ask),
      noteSent: async (sent) => {
        await deps.drops().reserved.noteSent(sent);
      },
    },
  });
  return { module, routes: [module.routes] };
}
