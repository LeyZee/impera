import type { CreatorId } from '@impera/contracts';

import { ownerHearsOf } from '../domain/parts';
import type { WatchDeps } from '../domain/ports';

import { PART_NAMES } from './part-names';

export interface WatchOutcome {
  /** Parts taken back because their session left her drops. */
  readonly takenBack: number;
  /** Removals the owners were told of; told again at each run, they hear of each once. */
  readonly waiting: number;
}

/**
 * `releases.watch` for one creator (ADR 0205 § 4): a session taken out of her drops takes back the parts it goes out
 * with, what Impera programs at Reveal takes its turn when that is open, then the owners hear of a part still in Reveal
 * that nobody deleted, before its hour when there is time.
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

  // What fails at Reveal never keeps the owners from hearing of a removal: it is thrown last.
  let failure: { readonly error: unknown } | null = null;
  try {
    await deps.publish?.(creatorId, now);
  } catch (error) {
    failure = { error };
  }

  let waiting = 0;
  for (const removal of await deps.book.dueRemovals(creatorId)) {
    if (!ownerHearsOf(removal, now)) continue;
    waiting += 1;
    await deps.tellOwners(
      {
        objectKey: `release_removal:${removal.releaseId}:${removal.kind}:${removal.since.toISOString()}`,
        message: {
          title: `À supprimer dans Reveal : ${PART_NAMES[removal.kind]}`,
          body: `Chez ${removal.creatorName}. Personne ne l’a encore fait`,
          url: `/sorties/${removal.releaseId}`,
        },
        // Its hour may be tonight: heard through the quiet hours.
        urgent: true,
      },
      now,
    );
  }
  if (failure !== null) throw failure.error;
  return { takenBack, waiting };
}
