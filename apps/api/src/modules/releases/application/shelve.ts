import type { CreatorId } from '@impera/contracts';

import type { PartToSend, ShelveDeps } from '../domain/ports';
import { isGivenBack } from '../domain/sending';
import { FEED_FOLDER } from '../domain/shelving';

/** The whole session first: a story's photo, sent alone before, would take a place that is not its own. */
const wholeFirst = (a: PartToSend, b: PartToSend): number =>
  Number(a.part.fileId !== null) - Number(b.part.fileId !== null);

/**
 * `releases.shelve` for one creator (ADR 0205, « rangement »): the photos and videos of the parts Impera will program,
 * and that her vault at Reveal does not hold, are put there, each once, in one folder. Only after the agency's yes, and
 * only for a gesture that is open. A part whose hour is near is a person's already. How many are there now.
 *
 * Reveal shows the last one added first, so a session goes from its last medium to its first: it then reads in her
 * order. One that has to wait holds the rest of its session back, or the order would be lost.
 */
export async function shelveReleases(
  deps: ShelveDeps,
  creatorId: CreatorId,
  clock: () => Date,
): Promise<number> {
  const work = (await deps.sendings.work(creatorId, clock())).filter(
    (one) => one.sending === null && !isGivenBack(one.part.at, clock()),
  );
  if (work.length === 0) return 0;
  const publisher = await deps.publisherOf(creatorId);
  if (publisher === null) return 0;
  const { platformAccountId } = publisher;
  let folder: Awaited<ReturnType<typeof publisher.vaultFolder>> | undefined;
  let kept = 0;
  const held = new Set<string>();
  // One session that fails leaves the others their turn; its error is thrown once they had it.
  const errors: unknown[] = [];
  for (const one of [...work].sort(wholeFirst)) {
    if (held.has(one.part.dropId)) continue;
    // Read for each part: the story and the post often go out with the same photo.
    const files = await deps.shelf.missing(creatorId, one, platformAccountId);
    if (files.length === 0) continue;
    folder ??= await publisher.vaultFolder(FEED_FOLDER);
    if (folder === 'unknown') break;
    if (folder === null) {
      await deps.tellOwners(
        {
          objectKey: `vault_folder_missing:${creatorId}`,
          message: {
            title: 'Vérifie le dossier dans le Vault de Reveal',
            body: `Vérifie qu’il existe un seul dossier « ${FEED_FOLDER} » à la racine. Le rangement est suspendu.`,
            url: `/sorties/${one.releaseId}`,
          },
          urgent: false,
        },
        clock(),
      );
      break;
    }
    for (const { progress, ...file } of [...files].reverse())
      try {
        const reached = await publisher.shelve(
          {
            open: (run) => deps.openMedium(creatorId, file.mediaAssetId, run),
            move: (from, to) => deps.shelf.move(creatorId, file, platformAccountId, from, to, clock()),
            clock,
          },
          { ...file, folder },
          progress,
        );
        if (reached.step === 'kept') kept += 1;
        else if (reached.step !== 'failed') {
          held.add(one.part.dropId);
          break;
        }
      } catch (error) {
        errors.push(error);
        held.add(one.part.dropId);
        break;
      }
  }
  if (errors.length > 0) throw errors[0];
  return kept;
}
