import type { PlatformAccountId } from '@impera/contracts';

import {
  findProgrammed,
  isProgrammable,
  publicationFailureOf,
  RevealPublishingError,
  type RevealProgress,
  type RevealPublication,
  type RevealPublicationFailure,
  type RevealPublicationKind,
  type RevealPublisherPort,
} from '../domain/reveal-publishing';
import {
  type FileToShelve,
  type RevealVaultPort,
  type ShelvingProgress,
  type VaultFolder,
} from '../domain/reveal-vault';

import { shelveInReveal, type ShelveDeps } from './shelve-reveal';
import { folderFor, type ReserveFolder } from './vault-folder';

/** How long one Reveal did not answer for is looked up before a person is asked to look. */
const UNCONFIRMED_AFTER_MS = 15 * 60_000;
/** Closer to its hour, the call could end after it, and Reveal would publish at once. */
const LEAD_MS = 2 * 60_000;

export interface PublishRevealDeps {
  readonly reveal: RevealPublisherPort;
  /** Her voice's guards, asked again right before Reveal is. */
  readonly textRefused: (text: string) => boolean;
  /** What Impera already holds in Reveal: never taken for the one whose answer was lost. */
  readonly knownRefs: () => Promise<ReadonlySet<string>>;
  /** Writes `to` only if it still stands at `from`; false when another pass moved it. */
  readonly move: (from: RevealProgress, to: RevealProgress) => Promise<boolean>;
}

/**
 * One pass over a publication the agency said yes to (ADR 0205, avenant du 26/12/2026). `programming` is written before
 * the call: after a crash or a lost answer what Reveal holds is read, and it is never sent again. It is `programmed`
 * only once read there, at its hour.
 */
export async function advanceRevealPublication(
  deps: PublishRevealDeps,
  publication: RevealPublication,
  progress: RevealProgress,
  now: Date,
): Promise<RevealProgress> {
  const { reveal } = deps;
  let current = progress;

  const move = async (to: RevealProgress): Promise<boolean> => {
    if (!(await deps.move(current, to))) return false;
    current = to;
    return true;
  };
  const fail = (reason: RevealPublicationFailure, ref: string | null = null): Promise<boolean> =>
    move({ step: 'failed', reason, ref });
  const waitedEnough = (since: Date): boolean => now.getTime() - since.getTime() >= UNCONFIRMED_AFTER_MS;

  if (current.step === 'waiting') {
    let accepted = false;
    if (!isProgrammable(publication)) await fail('unprogrammable');
    else if (deps.textRefused(publication.text)) await fail('text_refused');
    else if (publication.at.getTime() - now.getTime() < LEAD_MS) await fail('too_late');
    else if (await move({ step: 'programming', since: now })) {
      try {
        const ref = await reveal.program(publication);
        accepted = await move({ step: 'accepted', ref, since: now });
      } catch (error) {
        if (!(error instanceof RevealPublishingError)) throw error;
        const reason = publicationFailureOf(error.kind);
        if (reason !== null) await fail(reason);
        // Over a limit, Reveal surely did nothing: the next pass asks again.
        else if (error.kind === 'rate_limited') await move({ step: 'waiting' });
        // Else the answer is lost: the next pass looks for it.
      }
    }
    if (!accepted) return current;
  }

  // From here Reveal is only read: a refusal to read says nothing of the publication itself.
  try {
    if (current.step === 'programming') {
      const { since } = current;
      const ref = findProgrammed(
        publication,
        await reveal.around(publication.kind, publication.at),
        await deps.knownRefs(),
      );
      if (ref !== null) await move({ step: 'programmed', ref });
      else if (waitedEnough(since)) await fail('unconfirmed');
    } else if (current.step === 'accepted') {
      const { ref, since } = current;
      const shown = await reveal.read(publication.kind, ref);
      if (shown === null) {
        if (waitedEnough(since)) await fail('unconfirmed', ref);
      } else if (shown.at?.getTime() === publication.at.getTime()) await move({ step: 'programmed', ref });
      else await fail('wrong_hour', ref);
    }
  } catch (error) {
    if (!(error instanceof RevealPublishingError)) throw error;
    if (current.step === 'programming' && waitedEnough(current.since)) await fail('unconfirmed');
    if (current.step === 'accepted' && waitedEnough(current.since)) await fail('unconfirmed', current.ref);
  }
  return current;
}

export type RevealRemoval =
  /** Read as gone. */
  | 'removed'
  /** The fans are receiving it, or already did: nothing takes it back. */
  | 'already_leaving'
  /** Reveal refused: a person does it there. */
  | 'refused'
  /** Not known yet: ask again, taking back twice does no harm. */
  | 'again';

/** Takes a publication back from Reveal, and says it is done only once it is no longer there (ADR 0205 § 4). */
export async function removeFromReveal(
  reveal: Pick<RevealPublisherPort, 'read' | 'remove'>,
  kind: RevealPublicationKind,
  ref: string,
): Promise<RevealRemoval> {
  try {
    await reveal.remove(kind, ref);
    return (await reveal.read(kind, ref)) === null ? 'removed' : 'again';
  } catch (error) {
    if (!(error instanceof RevealPublishingError)) throw error;
    if (error.kind === 'already_leaving') return 'already_leaving';
    return publicationFailureOf(error.kind) === null ? 'again' : 'refused';
  }
}

export interface RevealPublications {
  /** The account Reveal links to this model. */
  readonly platformAccountId: PlatformAccountId;
  /** One pass over a publication, never sent twice. */
  advance(
    deps: Omit<PublishRevealDeps, 'reveal'>,
    publication: RevealPublication,
    progress: RevealProgress,
    now: Date,
  ): Promise<RevealProgress>;
  /** The one list of this name, whatever its case; `null` when there is none, two, or no answer. */
  listNamed(name: string): Promise<string | null>;
  /** `unknown`: Reveal did not answer, and nothing is said of it. */
  isOut(kind: RevealPublicationKind, ref: string, now: Date): Promise<boolean | 'unknown'>;
  remove(kind: RevealPublicationKind, ref: string): Promise<RevealRemoval>;
  /** The one folder of her vault with this name; `null` when there is none, or two. */
  vaultFolder(name: string): Promise<VaultFolder | null | 'unknown'>;
  /** One pass over a file of hers put into her vault there, never added twice. */
  shelve(
    deps: Omit<ShelveDeps, 'vault' | 'link'>,
    file: FileToShelve,
    progress: ShelvingProgress,
  ): Promise<ShelvingProgress>;
}

/** What another module may do of Reveal's publishing: a failure of Reveal is an answer here, never thrown. */
export function createRevealPublications(
  platformAccountId: PlatformAccountId,
  reveal: RevealPublisherPort,
  shelf: {
    readonly vault: RevealVaultPort;
    readonly reserveFolder?: () => Promise<ReserveFolder | null>;
    readonly link: (file: FileToShelve, ref: string, now: Date) => Promise<void>;
  },
): RevealPublications {
  const orUnknown = async <T>(ask: () => Promise<T>): Promise<T | 'unknown'> => {
    try {
      return await ask();
    } catch (error) {
      if (error instanceof RevealPublishingError) return 'unknown';
      throw error;
    }
  };
  return {
    platformAccountId,
    advance: (deps, publication, progress, now) =>
      advanceRevealPublication({ ...deps, reveal }, publication, progress, now),
    listNamed: async (name) => {
      const lists = await orUnknown(() => reveal.fanLists());
      if (lists === 'unknown') return null;
      const named = lists.filter((one) => one.name.trim().toLowerCase() === name.toLowerCase());
      return named.length === 1 ? (named[0]?.ref ?? null) : null;
    },
    isOut: (kind, ref, now) => orUnknown(() => reveal.isOut(kind, ref, now)),
    remove: (kind, ref) => removeFromReveal(reveal, kind, ref),
    vaultFolder: async (name) => {
      const reserve = await shelf.reserveFolder?.();
      if (reserve === null) return 'unknown';
      return orUnknown(() => folderFor(shelf.vault, name, reserve));
    },
    shelve: (deps, file, progress) =>
      shelveInReveal(
        { ...deps, vault: shelf.vault, link: (ref) => shelf.link(file, ref, deps.clock()) },
        file,
        progress,
      ),
  };
}
