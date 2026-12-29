import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { DescriptionQueue, DropStorage, ScratchRoom } from '../domain/ports';

export interface OpenMediumDeps {
  readonly storage: DropStorage;
  readonly queue: Pick<DescriptionQueue, 'target'>;
  readonly scratchDir: string;
  readonly room: ScratchRoom;
}

/** A medium of her library on this machine, as it is stored: cleaned, in a format the platforms read. */
export interface OpenedMedium {
  readonly path: string;
  readonly mime: string;
  readonly bytes: number;
}

/**
 * Runs on a photo or a video a live drop of hers holds, brought to this machine for that time only. `gone`: no live drop
 * holds it, or its original is erased; `no_room`: the disk is short, try later. A storage that does not answer throws.
 */
export async function openMedium<T>(
  { storage, queue, scratchDir, room }: OpenMediumDeps,
  creatorId: string,
  mediaAssetId: string,
  run: (medium: OpenedMedium) => Promise<T>,
): Promise<T | 'gone' | 'no_room'> {
  const target = await queue.target(creatorId, mediaAssetId);
  if (target === null || target.erased || target.kind === 'audio') return 'gone';
  const release = await room.take(target.bytes);
  if (release === null) return 'no_room';
  let dir: string | null = null;
  try {
    dir = await mkdtemp(join(scratchDir, 'impera-open-'));
    const path = join(dir, 'media');
    if (!(await storage.download(target.storageKey, path, target.bytes))) return 'gone';
    return await run({ path, mime: target.mime, bytes: target.bytes });
  } finally {
    if (dir !== null) await rm(dir, { recursive: true, force: true });
    release();
  }
}
