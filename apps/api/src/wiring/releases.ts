import { JOB_PAYLOADS, type CreatorId, type StoredPersona } from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import { defineTask } from '../jobs';
import { releaseWriterPersona } from '../modules/agent';
import type { ConnectorsModule } from '../modules/connectors';
import { outgoingMediaRefusalIn, type ContentDropsModule } from '../modules/content-drops';
import { createReleasesModule, type ReleasesDeps, type ReleasesModule } from '../modules/releases';

import type { Shared, TasksOf } from './shared';

export interface WiredReleases {
  readonly module: ReleasesModule;
  readonly tasks: TasksOf<'releases'>;
}

/** Her active persona version as the `persona` module stores it (`versions.active`), matched by shape. */
type ActiveVersion = (creatorId: string) => Promise<{
  readonly version: string;
  readonly creatorName: string;
  readonly persona: StoredPersona;
} | null>;

/**
 * Her releases (ADR 0205): prepared from the sessions `content-drops` gives, written by the voice in her active
 * persona's public words (`agent`), told to the owners by an Impera notification. What Impera programs at
 * Reveal by itself goes through the `connectors`, while `REVEAL_PUBLISHING` is on.
 */
export function wireReleases(
  shared: Shared,
  deps: {
    readonly gateway: Pick<LlmGateway, 'writeRelease'>;
    /** Late bound: her drops are wired after her releases. */
    readonly contentDrops: () => Pick<ContentDropsModule, 'releasable'>;
    readonly activePersona: ActiveVersion;
    readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
    readonly tellOwners: ReleasesDeps['tellOwners'];
    /** Late bound. `REVEAL_PUBLISHING`: off, Reveal is never called, not even read. */
    readonly connectors: () => Pick<ConnectorsModule, 'publicationsOf'>;
    readonly publishingOpen: boolean;
    readonly clock?: () => Date;
  },
): WiredReleases {
  const module = createReleasesModule({
    db: shared.db,
    requireRole: shared.requireRole,
    recentLogin: shared.recentLogin,
    publisherOf: deps.publishingOpen ? (creatorId) => deps.connectors().publicationsOf(creatorId) : null,
    mediaRefusal: outgoingMediaRefusalIn,
    sessions: (creatorId) => deps.contentDrops().releasable.sessions(creatorId),
    sessionAsked: (creatorId, due) => deps.contentDrops().releasable.sessionAsked(creatorId, due),
    openMedium: (creatorId, mediaAssetId, run) =>
      deps.contentDrops().releasable.openMedium(creatorId, mediaAssetId, run),
    withdrawnAmong: (creatorId, dropIds) => deps.contentDrops().releasable.withdrawnAmong(creatorId, dropIds),
    persona: async (creatorId) => {
      const stored = await deps.activePersona(creatorId);
      if (stored === null) return null;
      const persona = releaseWriterPersona(stored, new Date());
      return {
        creatorName: persona.creatorName,
        personaSheet: persona.personaSheet,
        blocking: (text) =>
          persona
            .check([text])
            .filter((violation) => violation.blocking)
            .map((violation) => violation.code),
      };
    },
    gateway: deps.gateway,
    tellOwners: deps.tellOwners,
    ...(deps.clock !== undefined && { clock: deps.clock }),
  });

  /** One creator after the other: the failure of one is logged, the others are read all the same. */
  const eachCreator = async (run: (creatorId: CreatorId) => Promise<void>): Promise<void> => {
    for (const creatorId of await deps.allCreatorIds()) {
      try {
        await run(creatorId);
      } catch (error) {
        shared.logger.error({ err: error, creatorId }, 'releases: a creator was left for the next run');
      }
    }
  };

  return {
    module,
    tasks: {
      'releases.prepare': defineTask(
        'releases.prepare',
        JOB_PAYLOADS['releases.prepare'],
        shared.logger,
        (_payload, context) =>
          eachCreator(async (creatorId) => {
            const outcome = await module.jobs.prepare(creatorId);
            if (outcome === 'off' || outcome === 'full' || outcome === 'nothing') return;
            context.logger.info({ creatorId, outcome }, 'releases: a session read for a release');
          }),
      ),
      'releases.watch': defineTask(
        'releases.watch',
        JOB_PAYLOADS['releases.watch'],
        shared.logger,
        (_payload, context) =>
          eachCreator(async (creatorId) => {
            const { takenBack } = await module.jobs.watch(creatorId);
            if (takenBack > 0)
              context.logger.info({ creatorId, takenBack }, 'releases: parts taken back with their session');
          }),
      ),
      'releases.shelve': defineTask(
        'releases.shelve',
        JOB_PAYLOADS['releases.shelve'],
        shared.logger,
        (_payload, context) =>
          eachCreator(async (creatorId) => {
            const kept = await module.jobs.shelve(creatorId);
            if (kept > 0) context.logger.info({ creatorId, kept }, 'releases: media put into her vault');
          }),
      ),
    },
  };
}
