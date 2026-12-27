import { JOB_PAYLOADS } from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import { mediaBucket } from '../config';
import { defineTask } from '../jobs';
import {
  createContentDropsModule,
  type ContentDropsModule,
  type DropStorage,
  type ReadyVideoLines,
  type ScriptVersions,
} from '../modules/content-drops';
import { rhythmIn } from '../modules/creator-week';
import { createDropDescriptions } from '../modules/media';

import type { Routes, Shared, TasksNamed } from './shared';

export interface WiredContentDrops {
  readonly module: ContentDropsModule;
  /** `content_drops.drop_received` is the trend watch's to handle (`wiring/trends.ts`, VEI-01 d3). */
  readonly tasks: TasksNamed<
    | 'content_drops.receive_file'
    | 'content_drops.convert_file'
    | 'content_drops.erase_originals'
    | 'content_drops.describe_file'
    | 'content_drops.summarize_script'
    | 'content_drops.describe_backlog'
    | 'content_drops.make_thumbnail'
    | 'content_drops.thumbnail_backlog'
  >;
  readonly routes: readonly Routes[];
}

/**
 * Her drops and the agency's requests (CR-06), their files sent to the media bucket (`S3_*`) and received by a job. Her
 * script drop reads the library's frozen versions (`scriptVersions`), wired after it by the composition root.
 */
export function wireContentDrops(
  shared: Shared,
  deps: {
    readonly scriptVersions: ScriptVersions;
    /** The vision AI that describes each photo and video she drops (ADR 0083). */
    readonly vision: Pick<LlmGateway, 'describeDrop' | 'transcribe' | 'promptHashes'>;
    /** The brain that tells each script she sends, from its cards and its media's descriptions (ADR 0083 § 6). */
    readonly brain: Pick<LlmGateway, 'summarizeScript' | 'promptHashes'>;
    readonly storage?: DropStorage;
    /** Told each time a medium of hers is described (ADR 0164 § 9): whoever proposes something from it. */
    readonly onDescribed?: (creatorId: string, mediaAssetId: string, correlationId: string) => Promise<void>;
    /** The owner's « Vidéos déjà tournées » (custom orders): the types a video to sell takes (ADR 0163 § 7). */
    readonly readyVideos?: ReadyVideoLines;
    /** Whether a fan's order waits for her drop (custom orders). */
    readonly orderTakesDrop?: (creatorId: string, orderId: string) => Promise<boolean>;
  },
): WiredContentDrops {
  const module = createContentDropsModule({
    db: shared.db,
    adminDb: shared.adminDb,
    bucket: mediaBucket(shared.config),
    requireRole: shared.requireRole,
    recentLogin: shared.recentLogin,
    scriptVersions: deps.scriptVersions,
    describer: createDropDescriptions({ adminDb: shared.adminDb, gateway: deps.vision }),
    brain: deps.brain,
    // Her rhythm, the one her week and her day read too (audit du 03/12).
    rhythmIn,
    ...(deps.storage !== undefined && { storage: deps.storage }),
    ...(deps.onDescribed !== undefined && { onDescribed: deps.onDescribed }),
    ...(deps.readyVideos !== undefined && { readyVideos: deps.readyVideos }),
    ...(deps.orderTakesDrop !== undefined && { orderTakesDrop: deps.orderTakesDrop }),
  });
  return {
    module,
    tasks: {
      'content_drops.receive_file': defineTask(
        'content_drops.receive_file',
        JOB_PAYLOADS['content_drops.receive_file'],
        shared.logger,
        (payload) => module.jobs.receiveFile(payload.fileId, payload.correlationId),
      ),
      'content_drops.convert_file': defineTask(
        'content_drops.convert_file',
        JOB_PAYLOADS['content_drops.convert_file'],
        shared.logger,
        (payload) => module.jobs.convertFile(payload.fileId, payload.correlationId),
      ),
      'content_drops.describe_file': defineTask(
        'content_drops.describe_file',
        JOB_PAYLOADS['content_drops.describe_file'],
        shared.logger,
        async (payload, context) => {
          const outcome = await module.jobs.describeFile(
            payload.creatorId,
            payload.mediaAssetId,
            payload.correlationId,
          );
          context.logger.info(
            { mediaAssetId: payload.mediaAssetId, outcome },
            'content drops: dropped media described',
          );
        },
      ),
      'content_drops.summarize_script': defineTask(
        'content_drops.summarize_script',
        JOB_PAYLOADS['content_drops.summarize_script'],
        shared.logger,
        async (payload, context) => {
          const outcome = await module.jobs.summarizeScript(
            payload.creatorId,
            payload.dropId,
            payload.correlationId,
          );
          context.logger.info({ dropId: payload.dropId, outcome }, 'content drops: sent script summarized');
        },
      ),
      'content_drops.describe_backlog': defineTask(
        'content_drops.describe_backlog',
        JOB_PAYLOADS['content_drops.describe_backlog'],
        shared.logger,
        async (payload, context) => {
          context.logger.info(
            await module.jobs.describeBacklog(payload.creatorId ?? null, `job:${context.jobId}`),
            'content drops: media and scripts waiting for a description enqueued again',
          );
        },
      ),
      'content_drops.make_thumbnail': defineTask(
        'content_drops.make_thumbnail',
        JOB_PAYLOADS['content_drops.make_thumbnail'],
        shared.logger,
        async (payload, context) => {
          const outcome = await module.jobs.makeThumbnail(
            payload.creatorId,
            payload.mediaAssetId,
            payload.correlationId,
          );
          context.logger.info(
            { mediaAssetId: payload.mediaAssetId, outcome },
            'content drops: reduced picture of a medium',
          );
        },
      ),
      'content_drops.thumbnail_backlog': defineTask(
        'content_drops.thumbnail_backlog',
        JOB_PAYLOADS['content_drops.thumbnail_backlog'],
        shared.logger,
        async (_payload, context) => {
          context.logger.info(
            { media: await module.jobs.thumbnailBacklog(`job:${context.jobId}`) },
            'content drops: media without a reduced picture enqueued',
          );
        },
      ),
      'content_drops.erase_originals': defineTask(
        'content_drops.erase_originals',
        JOB_PAYLOADS['content_drops.erase_originals'],
        shared.logger,
        async (_payload, context) => {
          context.logger.info(
            await module.jobs.eraseOriginals(`job:${context.jobId}`),
            'content drops: unfinished sends refused, originals announced and erased',
          );
        },
      ),
    },
    routes: [module.routes],
  };
}
