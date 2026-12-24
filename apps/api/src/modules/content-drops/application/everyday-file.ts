import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { CreatorId, EverydayMedium, FanId, MediaAssetId } from '@impera/contracts';

import type { DropStorage } from '../domain/ports';

/** The original of an everyday photo or video, on this machine only for the time of `use` (ADR 0203 § 10). */
export interface EverydayFile {
  readonly kind: EverydayMedium;
  readonly mime: string;
  readonly bytes: number;
  /** `null` when the original left the storage meanwhile. */
  withFile<T>(use: (path: string) => Promise<T>): Promise<T | null>;
}

export interface EverydayFileAsk {
  readonly creatorId: CreatorId;
  readonly fanId: FanId;
  readonly mediaAssetId: MediaAssetId;
}

/** Its original, cleaned of its metadata when it arrived (ADR 0055 § 3), read from the storage when it leaves. */
export async function everydayFile(
  deps: {
    readonly storage: Pick<DropStorage, 'download'> | null;
    readonly scratchDir: string;
    readonly originalFor: (ask: EverydayFileAsk) => Promise<{
      readonly kind: EverydayMedium;
      readonly storageKey: string;
      readonly mime: string;
      readonly bytes: number;
    } | null>;
  },
  ask: EverydayFileAsk,
): Promise<EverydayFile | null> {
  const { storage, scratchDir } = deps;
  if (storage === null) return null;
  const original = await deps.originalFor(ask);
  if (original === null) return null;
  const { storageKey, ...file } = original;
  return {
    ...file,
    withFile: async (use) => {
      const dir = await mkdtemp(join(scratchDir, 'impera-everyday-'));
      try {
        const path = join(dir, 'media');
        return (await storage.download(storageKey, path, file.bytes)) ? await use(path) : null;
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
