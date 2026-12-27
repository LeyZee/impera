/**
 * Putting a file of hers into her vault at Reveal with the agency's key (ADR 0205, « rangement »). Pure. The file goes
 * straight to the address Reveal gives for it, then Reveal is asked to add it. Reveal has no idempotency key here, so
 * each file carries a name of its own, by which it is found again.
 */
import type { RevealPublishingFailure } from './reveal-publishing';

export interface FileToShelve {
  readonly mediaAssetId: string;
  readonly kind: 'image' | 'video';
  /** Its name in the vault, always the same for a file: a lost one is found by it. */
  readonly name: string;
  readonly folder: VaultFolder;
}

export interface VaultFolder {
  /** null is the root. Missing means Reveal did not say. */
  readonly parentRef?: string | null;

  readonly ref: string;
  readonly name: string;
}

/** The file on this machine, while it is being sent. */
export interface LocalFile {
  readonly path: string;
  readonly mime: string;
  readonly bytes: number;
}

interface RevealUpload {
  readonly key: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface RevealVaultPort {
  startUpload(name: string, file: LocalFile): Promise<RevealUpload>;
  /** The bytes to the address Reveal gave: until `add`, nothing shows in the vault. */
  send(upload: RevealUpload, file: LocalFile): Promise<void>;
  /** Asked once: a lost answer is looked up by `named`. Its id in the vault. */
  add(uploadKey: string, name: string, folderRef: string): Promise<string>;
  /** The one medium of her vault with this name; `null` when there is none, or more than one. */
  named(name: string, folderRef: string): Promise<string | null>;
  createFolder(name: string, parentRef: string | null): Promise<string | null>;
  folders(): Promise<readonly VaultFolder[]>;
}

/** One key, one model of Reveal. */
export type RevealVaultOf = (platformModelId: string) => RevealVaultPort;

export type ShelvingFailure = 'too_heavy' | 'file_gone' | 'refused' | 'unconfirmed';

/** Where a file stands. Each step is written before the next one is asked of Reveal. */
export type ShelvingProgress =
  | { readonly step: 'waiting' }
  | { readonly step: 'sending'; readonly since: Date }
  /** Written before Reveal is asked to add it: from here it is looked for, never added again unless surely refused. */
  | { readonly step: 'adding'; readonly since: Date }
  | { readonly step: 'kept'; readonly ref: string }
  | { readonly step: 'failed'; readonly reason: ShelvingFailure };

/** What Reveal's documentation takes (26/12/2026). */
const MAX_BYTES = { image: 100_000_000, video: 5_000_000_000 } as const;

export const isTooHeavy = (kind: FileToShelve['kind'], bytes: number): boolean => bytes > MAX_BYTES[kind];

/** Letters and digits alone: an accent, a capital or a dot typed otherwise is still the same folder. */
const plain = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();

/** The one folder of this name; `null` when there is none, or two: nobody guesses which. */
export function folderNamed(folders: readonly VaultFolder[], name: string): VaultFolder | null {
  const named = folders.filter((one) => plain(one.name) === plain(name));
  return named.length === 1 ? (named[0] ?? null) : null;
}

/** What a refusal ends with; `null` when the file may be tried again: the key can gain the access it lacks. */
export const shelvingFailureOf = (kind: RevealPublishingFailure): ShelvingFailure | null =>
  kind === 'refused' || kind === 'text_refused' || kind === 'already_leaving' ? 'refused' : null;
