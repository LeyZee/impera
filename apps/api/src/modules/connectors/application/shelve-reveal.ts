import { RevealPublishingError } from '../domain/reveal-publishing';
import {
  isTooHeavy,
  shelvingFailureOf,
  type FileToShelve,
  type LocalFile,
  type RevealVaultPort,
  type ShelvingProgress,
} from '../domain/reveal-vault';

/** A send cut off by a crash is taken again after this: longer than the longest send. */
const SENDING_HELD_MS = 60 * 60_000;
/** How long a file whose answer was lost is looked for before a person is asked to look. */
const UNCONFIRMED_AFTER_MS = 15 * 60_000;

export interface ShelveDeps {
  readonly vault: RevealVaultPort;
  /** Runs on the file, brought here for that time only; `gone`: its original is erased; `no_room`: not now. */
  readonly open: <T>(run: (file: LocalFile) => Promise<T>) => Promise<T | 'gone' | 'no_room'>;
  /** Writes `to` only if it still stands at `from`; false when another run moved it, or it may no longer go out. */
  readonly move: (from: ShelvingProgress, to: ShelvingProgress) => Promise<boolean>;
  /** The medium of the vault linked to ours in the library: replayable. */
  readonly link: (ref: string) => Promise<void>;
  readonly clock: () => Date;
}

/**
 * One file put into her vault at Reveal, once (ADR 0205, « rangement »). `adding` is written before Reveal is asked to
 * add it: after a crash or a lost answer it is looked for by its name, never added again.
 */
export async function shelveInReveal(
  deps: ShelveDeps,
  { kind, name, folder }: FileToShelve,
  progress: ShelvingProgress,
): Promise<ShelvingProgress> {
  const { vault, clock } = deps;
  let current = progress;
  const move = async (to: ShelvingProgress): Promise<boolean> => {
    if (!(await deps.move(current, to))) return false;
    current = to;
    return true;
  };
  const keep = async (ref: string): Promise<void> => {
    await deps.link(ref);
    await move({ step: 'kept', ref });
  };
  const waited = (since: Date, ms: number): boolean => clock().getTime() - since.getTime() >= ms;

  const send = async (file: LocalFile): Promise<void> => {
    if (isTooHeavy(kind, file.bytes)) {
      await move({ step: 'failed', reason: 'too_heavy' });
      return;
    }
    const upload = await vault.startUpload(name, file);
    await vault.send(upload, file);
    if (await move({ step: 'adding', since: clock() }))
      await keep(await vault.add(upload.key, name, folder.ref));
  };

  if (current.step === 'kept' || current.step === 'failed') return current;
  try {
    if (current.step === 'adding') {
      const { since } = current;
      const ref = await vault.named(name, folder.ref);
      if (ref !== null) await keep(ref);
      else if (waited(since, UNCONFIRMED_AFTER_MS)) await move({ step: 'failed', reason: 'unconfirmed' });
      return current;
    }
    if (current.step === 'sending' && !waited(current.since, SENDING_HELD_MS)) return current;
    if (!(await move({ step: 'sending', since: clock() }))) return current;
    const opened = await deps.open(send);
    if (opened === 'gone') await move({ step: 'failed', reason: 'file_gone' });
    else if (opened === 'no_room') await move({ step: 'waiting' });
  } catch (error) {
    if (!(error instanceof RevealPublishingError)) {
      // The storage did not answer: nothing was added, the next run takes it again.
      if (current.step === 'sending') await move({ step: 'waiting' });
      throw error;
    }
    // No answer to the adding says nothing of what Reveal did: it is looked for at the next runs, for a while.
    if (current.step === 'adding' && (progress.step === 'adding' || error.kind === 'unavailable')) {
      if (waited(current.since, UNCONFIRMED_AFTER_MS)) await move({ step: 'failed', reason: 'unconfirmed' });
      return current;
    }
    const reason = shelvingFailureOf(error.kind);
    await move(reason === null ? { step: 'waiting' } : { step: 'failed', reason });
  }
  return current;
}
