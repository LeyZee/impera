import {
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  MEDIA_VOCABULARY_VERSION,
  MediaAssetIdSchema,
  newId,
  type ContentDropId,
  type CreatorId,
} from '@impera/contracts';
import { schema } from '@impera/db';
import type { TestDb } from '@impera/db/testing';
import { z } from 'zod';

import type { DropStorage } from '../../modules/content-drops';

/** One grey dot. */
const PICTURE = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z',
  'base64',
);
const unexpected = (): Promise<never> => Promise.reject(new Error('only a picture is read in this world'));

/** A storage whose every picture is there, to open the screens that show one: nothing is written nor sent to it. */
export const pictureStorage: DropStorage = {
  openUpload: unexpected,
  startUpload: unexpected,
  storedParts: unexpected,
  partUrl: unexpected,
  completeUpload: unexpected,
  sizeOf: unexpected,
  remove: unexpected,
  download: unexpected,
  upload: unexpected,
  read: () => Promise.resolve(bytesOf(PICTURE)),
};
async function* bytesOf(bytes: Uint8Array): AsyncGenerator<Uint8Array> {
  yield await Promise.resolve(bytes);
}

/** A drop of hers ready to go out: one photo, kept, described at this level, by a person unless said otherwise. Invented (ADR 0010). */
export async function readyDrop(
  db: TestDb['admin']['db'],
  {
    creatorId,
    by,
    level = 'soft',
    validated = true,
  }: { creatorId: CreatorId; by: string; level?: 'soft' | 'explicit'; validated?: boolean },
): Promise<ContentDropId> {
  const dropId = newId(ContentDropIdSchema);
  const asset = newId(MediaAssetIdSchema);
  await db
    .insert(schema.contentDrops)
    .values({ id: dropId, creatorId, category: 'feed_shoot', state: 'ready', createdBy: by });
  await db.insert(schema.mediaAssets).values({
    id: asset,
    creatorId,
    kind: 'image',
    origin: 'creator',
    storageKey: `media/${creatorId}/${asset}`,
    thumbnailKey: `thumbnails/${creatorId}/${asset}.jpg`,
    thumbnailedAt: new Date(),
    mime: 'image/jpeg',
    bytes: 3,
    sha256: asset.replaceAll('-', '').padEnd(64, '0'),
  });
  await db.insert(schema.contentDropFiles).values({
    id: newId(ContentDropFileIdSchema),
    creatorId,
    dropId,
    position: 0,
    kind: 'image',
    mime: 'image/jpeg',
    bytes: 3,
    state: 'kept',
    mediaAssetId: asset,
  });
  await db.insert(schema.mediaDescriptions).values({
    id: newId(z.uuid()),
    creatorId,
    mediaAssetId: asset,
    vocabularyVersion: MEDIA_VOCABULARY_VERSION,
    content: {
      vocabularyVersion: MEDIA_VOCABULARY_VERSION,
      kind: 'image',
      factualDescription: 'Elle sourit.',
      durationS: null,
      segments: [],
      intensity: level,
      anatomyVisible: [],
      castMode: 'not_visible',
      mood: [],
      setting: null,
      audio: null,
      textVisible: null,
      quality: 'acceptable',
      confidenceLow: false,
      notVisible: false,
      flags: [],
      detailed: 'Elle sourit.',
    },
    model: 'test',
    promptHash: 'test',
    ...(validated && { validatedBy: by, validatedAt: new Date() }),
  });
  return dropId;
}
