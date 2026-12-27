import { RevealPublishingError } from '../domain/reveal-publishing';
import { folderNamed, type RevealVaultPort, type VaultFolder } from '../domain/reveal-vault';

/** Returns true only for the worker that committed the first intent for this destination. */
export type ReserveFolder = (name: string, parent: string | null) => Promise<boolean>;

type Lookup = Pick<RevealVaultPort, 'folders' | 'createFolder'>;

/** Read-only unless a guarded reservation is supplied. Never substitute the root for a missing parent. */
export async function folderFor(
  vault: Lookup,
  name: string,
  reserve?: ReserveFolder,
  parent: string | null = null,
): Promise<VaultFolder | null | 'unknown'> {
  if (!name.trim() || name.trim() !== name || Array.from(name).length > 100 || parent === '') return null;
  const first = await vault.folders();
  if (!reserve) return parent === null ? folderNamed(first, name) : null;
  function match(list: readonly VaultFolder[]): VaultFolder | null | undefined {
    if (parent !== null) {
      const parents = list.filter((f) => f.ref === parent);
      if (parents.length !== 1 || parents[0]?.parentRef !== null) return null;
    }
    const named = list.filter((f) => f.name === name);
    if (named.some((f) => f.parentRef === undefined)) return null;
    const at = named.filter((f) => f.parentRef === parent);
    if (!at.length) return undefined;
    const [one] = at;
    return one && at.length === 1 && list.filter((f) => f.ref === one.ref).length === 1 ? one : null;
  }
  const current = match(first);
  if (current !== undefined) return current;
  let expected: string | null = null;
  if (await reserve(name, parent)) {
    try {
      expected = await vault.createFolder(name, parent);
    } catch (error) {
      if (!(error instanceof RevealPublishingError) || error.kind !== 'unavailable') throw error;
    }
  }
  // Another worker, a duplicate, a lost response and a successful POST all need the same proof.
  const verified = match(await vault.folders());
  if (verified === undefined) return 'unknown';
  if (verified === null || (expected !== null && verified.ref !== expected)) return null;
  return verified;
}
