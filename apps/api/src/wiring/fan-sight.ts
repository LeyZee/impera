import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CreatorIdSchema, err, ok, PlatformAccountIdSchema } from '@impera/contracts';
import { DEFAULT_LLM_CONFIG, loadPrompt, type LlmGateway } from '@impera/llm';

import {
  createMediaSight,
  MEDIA_MAX_BYTES,
  type FetchMedia,
  type MediaSight,
  type StorySight,
} from '../modules/agent';
import type { FanMediaFiles, StoryPictures } from '../modules/connectors';
import {
  createFfmpegMediaTools,
  createGatewaySenser,
  createGatewayTranscriber,
  createInMemoryDescriptionStore,
  createMediaDescriber,
  mediaKindOf,
  sniffMediaType,
  type MediaDescriber,
} from '../modules/media';

/** The name every folder of his file starts with, in the system's temporary folder. */
const FOLDER_PREFIX = 'fan-media-';

/** Older than this, a folder of his file is left from a process that died: no read lasts that long. */
const LEFTOVER_AFTER_MS = 10 * 60 * 1000;

/** How many descriptions of his media this process keeps by content: one media seen twice is paid once. */
const SEEN_KEPT = 500;

interface FanSightLogger {
  info(object: object, message: string): void;
  warn(object: object, message: string): void;
}

/**
 * His file read from the platform into memory (ADR 0199): written to a folder made for it alone, read, then the folder
 * removed, read or not. Nothing of the file or of what it shows is logged.
 */
export function createFanMediaFetch(deps: {
  readonly files: FanMediaFiles;
  readonly logger: FanSightLogger;
}): FetchMedia {
  return async (media) => {
    const dir = await mkdtemp(join(tmpdir(), FOLDER_PREFIX));
    try {
      const path = join(dir, 'file');
      const outcome = await deps.files.fetch(
        {
          creatorId: CreatorIdSchema.parse(media.creatorId),
          platformAccountId: PlatformAccountIdSchema.parse(media.platformAccountId),
          platformConversationId: media.platformConversationId,
          platformMessageId: media.platformMessageId,
          platformMediaId: media.platformMediaId,
          path,
          correlationId: `sight:${media.platformMessageId}`,
        },
        deps.logger,
      );
      switch (outcome.status) {
        case 'fetched':
          if (outcome.bytes > MEDIA_MAX_BYTES) return err('too_large');
          return ok({
            mediaType: outcome.contentType ?? 'application/octet-stream',
            data: new Uint8Array(await readFile(path)),
          });
        case 'gone':
          return err('gone');
        case 'unreadable':
          return err('unsupported');
        case 'later':
          throw new Error('fan media: read later');
        case 'unavailable':
          throw new Error(`fan media: ${outcome.reason}`);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
}

/**
 * Lyah's sight of his photos and videos (ADR 0199), behind her switch read at each media: off, `sight_off`, and the
 * composer hands the message to a human as before. On, the file is read from the platform and described by the vision
 * model, kept by content in this process only.
 */
export function createFanSight(deps: {
  readonly sightOn: (creatorId: string) => Promise<boolean>;
  readonly fetchMedia: FetchMedia;
  readonly describer: MediaDescriber;
}): MediaSight {
  const sight = createMediaSight({ fetchMedia: deps.fetchMedia, describer: deps.describer });
  return {
    async see(media) {
      if (!(await deps.sightOn(media.creatorId))) return err('sight_off');
      return sight.see(media);
    },
  };
}

/**
 * What the story he answers shows (ADR 0213 § 20): her own picture, described once per content. One the model is unsure
 * of, or flags, is not told: she answers as if she did not see it.
 */
export function createStorySight(deps: {
  readonly pictures: StoryPictures;
  readonly describer: MediaDescriber;
}): StorySight {
  return async (message) => {
    const data = await deps.pictures({
      creatorId: CreatorIdSchema.parse(message.creatorId),
      platformAccountId: PlatformAccountIdSchema.parse(message.platformAccountId),
      platformConversationId: message.platformConversationId,
      platformMessageId: message.platformMessageId,
    });
    const mediaType = data === null ? undefined : sniffMediaType(data);
    if (data === null || mediaType === undefined || mediaKindOf(mediaType) !== 'image') return null;
    const described = await deps.describer.describe({ origin: 'creator', mediaType, data });
    if (!described.ok) return null;
    const { factualDescription, notVisible, confidenceLow, flags } = described.value;
    return notVisible || confidenceLow || flags.length > 0 ? null : factualDescription;
  };
}

/** The describer of his media on the app's gateway (`sense`, and `transcribe` for a video's sound). */
export function createFanDescriber(gateway: Pick<LlmGateway, 'sense' | 'transcribe'>): MediaDescriber {
  return createMediaDescriber({
    sense: createGatewaySenser(gateway),
    transcribe: createGatewayTranscriber(gateway),
    store: createInMemoryDescriptionStore(SEEN_KEPT),
    tools: createFfmpegMediaTools(),
    senseVersion: `${DEFAULT_LLM_CONFIG.roles.sense.model}:${loadPrompt('sense').hash.slice(0, 12)}`,
  });
}

/**
 * At start-up (Sécurité 10/12): the folders of his files a process left when it died between writing and removing
 * them. Only ours (their prefix), only old ones, so a read in flight in another process on the same machine is kept.
 * Returns how many were removed; nothing of them is logged.
 */
export async function sweepFanMediaLeftovers(now: Date, root: string = tmpdir()): Promise<number> {
  let removed = 0;
  for (const name of await readdir(root)) {
    if (!name.startsWith(FOLDER_PREFIX)) continue;
    const folder = join(root, name);
    try {
      const { isDirectory, mtimeMs } = await stat(folder).then((s) => ({
        isDirectory: s.isDirectory(),
        mtimeMs: s.mtimeMs,
      }));
      if (!isDirectory || now.getTime() - mtimeMs < LEFTOVER_AFTER_MS) continue;
      await rm(folder, { recursive: true, force: true });
      removed += 1;
    } catch {
      // Removed meanwhile by its own process: nothing left to do.
    }
  }
  return removed;
}
