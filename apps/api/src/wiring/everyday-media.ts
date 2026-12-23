import { everydayFolderIn } from '../modules/content-drops';
import { createEverydayMediaModule, type EverydayMediaModule } from '../modules/everyday-media';

import type { Routes, Shared } from './shared';

/** Her everyday subjects (ADR 0203): noted by the agent's turn, answered by her, read by her team. A leaf. */
export function wireEverydayMedia(shared: Shared): {
  readonly module: EverydayMediaModule;
  readonly routes: readonly Routes[];
} {
  const module = createEverydayMediaModule({
    db: shared.db,
    requireRole: shared.requireRole,
    folderIn: everydayFolderIn,
  });
  return { module, routes: [module.routes] };
}
