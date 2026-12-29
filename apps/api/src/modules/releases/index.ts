/** Public entry point of the `releases` module (ADR 0205, « Sortie »). Other modules import this file only. */
import type { CreatorId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { LlmGateway } from '@impera/llm';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { releaseDays } from './application/days';
import { prepareNext, type PrepareOutcome } from './application/prepare';
import { publishReleases } from './application/publish';
import { releaseReviews } from './application/reviews';
import { shelveReleases } from './application/shelve';
import { watchReleases, type WatchOutcome } from './application/watch';
import type {
  PrepareDeps,
  PublishDeps,
  ReleaseBook,
  SessionAsked,
  ShelveDeps,
  TellOwners,
  WatchDeps,
} from './domain/ports';
import { createReleaseMechanics } from './infra/db/mechanics';
import { createReleasePublishingStore } from './infra/db/publishing-store';
import { createReleaseBook } from './infra/db/release-book';
import { createAgencyReleases, createHerReleases, type MediaRefusal } from './infra/db/release-store';
import { createReleaseReviews } from './infra/db/review-reader';
import { createSendingBook } from './infra/db/sending-book';
import { createReleaseSettingsStore } from './infra/db/settings-store';
import { createShelfBook } from './infra/db/shelf-book';
import { createGatewayReleaseWriter } from './infra/gateway-writer';
import { createReleaseRoutes, type RequireRole } from './infra/http/routes';

export interface ReleasesModule {
  readonly name: 'releases';
  /** Mounted under `/v1`: the agency's `/releases`, `/release-days`, `/release-reviews` and `/creators/:creatorId/releases/…`, the owner's `/creators/:creatorId/release-publishing`, her `/creator-space/releases` and `/creator-space/release-review`. */
  readonly routes: FastifyPluginAsyncZod;
  /** The door of the code that prepares a release: one creator at a time, once per drop. */
  readonly preparing: Pick<ReleaseBook, 'prepare'>;
  readonly jobs: {
    /** `releases.prepare` for one creator: her next session becomes a release to read (§ 7). */
    prepare(creatorId: CreatorId): Promise<PrepareOutcome>;
    /** `releases.watch` for one creator: sessions gone taken back, what Impera programs at Reveal, removals nobody did told to the owners (§ 4). */
    watch(creatorId: CreatorId): Promise<WatchOutcome>;
    /** `releases.shelve` for one creator: the media Impera will publish put into her vault at Reveal. How many. */
    shelve(creatorId: CreatorId): Promise<number>;
  };
}

export interface ReleasesDeps {
  /** Application role: her account, the agency's, and the code that prepares under its own name. */
  readonly db: Database;
  readonly requireRole: RequireRole;
  readonly recentLogin: preValidationAsyncHookHandler;
  /** Why a media may not go out on Reveal: the drops' to say, plugged by the composition root. */
  readonly mediaRefusal: MediaRefusal;
  /** Her sessions that may go out, and those that left her drops: the drops' to say too. */
  readonly sessions: PrepareDeps['sessions'];
  readonly sessionAsked: SessionAsked;
  readonly withdrawnAmong: WatchDeps['withdrawnAmong'];
  /** Her public voice and its guards (`agent`), from her active persona. */
  readonly persona: PrepareDeps['persona'];
  /** The voice that writes the texts, under the daily cap. */
  readonly gateway: Pick<LlmGateway, 'writeRelease'>;
  readonly tellOwners: TellOwners;
  /** Her account at Reveal, for what Impera programs there itself; `null` while the server's switch is off. */
  readonly publisherOf: PublishDeps['publisherOf'] | null;
  /** A photo or a video of her drops, for the time it takes to send it there. */
  readonly openMedium: ShelveDeps['openMedium'];
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createReleasesModule(deps: ReleasesDeps): ReleasesModule {
  const clock = deps.clock ?? (() => new Date());
  const book = createReleaseBook(deps.db);
  const { sessions, sessionAsked, withdrawnAmong, persona, tellOwners, publisherOf } = deps;
  const sendings = createSendingBook(deps.db, deps.mediaRefusal);
  const shelf = createShelfBook(deps.db, deps.mediaRefusal);
  const writer = createGatewayReleaseWriter(deps.gateway);
  const mechanics = createReleaseMechanics(deps.db);
  const settings = createReleaseSettingsStore(deps.db);
  const reviews = createReleaseReviews(deps.db);
  return {
    name: 'releases',
    routes: createReleaseRoutes({
      agency: createAgencyReleases(deps.db, deps.mediaRefusal),
      hers: createHerReleases(deps.db),
      settings,
      publishing: createReleasePublishingStore(deps.db),
      publishingOpen: publisherOf !== null,
      recentLogin: deps.recentLogin,
      days: (actor, now) => releaseDays({ settings, book, sessions, persona, sessionAsked }, actor, now),
      reviews: (actor, now) => releaseReviews({ settings, reviews }, actor, now),
      herReview: (userId, now) => reviews.hers(userId, now),
      requireRole: deps.requireRole,
      clock,
    }),
    preparing: book,
    jobs: {
      prepare: (creatorId) =>
        prepareNext({ book, sessions, persona, writer, mechanics, tellOwners }, creatorId, clock()),
      watch: (creatorId) =>
        watchReleases(
          {
            book,
            withdrawnAmong,
            tellOwners,
            ...(publisherOf !== null && {
              publish: (id: CreatorId, now: Date) =>
                publishReleases({ sendings, publisherOf, persona, tellOwners }, id, now),
            }),
          },
          creatorId,
          clock(),
        ),
      shelve: (creatorId) =>
        publisherOf === null
          ? Promise.resolve(0)
          : shelveReleases(
              { sendings, shelf, publisherOf, tellOwners, openMedium: deps.openMedium },
              creatorId,
              clock,
            ),
    },
  };
}
