import type { CreatorId, ReleasePartKind } from '@impera/contracts';

import { ownerHearsOf } from '../domain/parts';
import type { WatchDeps } from '../domain/ports';

const PART_NAMES: Readonly<Record<ReleasePartKind, string>> = {
  story: 'la story',
  post: 'le post',
  mass_dm: 'le Mass DM',
};

export interface WatchOutcome {
  /** Parts taken back because their session left her drops. */
  readonly takenBack: number;
  /** Removals the owners were told of; told again at each run, they hear of each once. */
  readonly waiting: number;
}

/**
 * `releases.watch` for one creator (ADR 0205 § 4): a session taken out of her drops takes back the parts it goes out
 * with, then the owners hear of a part still in Reveal that nobody deleted, before its hour when there is time.
 */
export async function watchReleases(deps: WatchDeps, creatorId: CreatorId, now: Date): Promise<WatchOutcome> {
  let takenBack = 0;
  const dropIds = await deps.book.dropsGoingOut(creatorId);
  for (const drop of await deps.withdrawnAmong(creatorId, dropIds))
    takenBack += await deps.book.dropGone(
      creatorId,
      drop.dropId,
      drop.byHer ? 'withdrawn' : 'media_gone',
      now,
    );

  let waiting = 0;
  for (const removal of await deps.book.dueRemovals(creatorId)) {
    if (!ownerHearsOf(removal, now)) continue;
    waiting += 1;
    await deps.tellOwners(
      {
        objectKey: `release_removal:${removal.releaseId}:${removal.kind}:${removal.since.toISOString()}`,
        message: {
          title: `À supprimer dans Reveal : ${PART_NAMES[removal.kind]}`,
          body: `« ${removal.title} », chez ${removal.creatorName}. Personne ne l’a encore fait`,
          url: `/sorties/${removal.releaseId}`,
        },
        // Its hour may be tonight: heard through the quiet hours.
        urgent: true,
      },
      now,
    );
  }
  return { takenBack, waiting };
}
