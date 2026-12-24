import type { Currency } from '@impera/contracts';

import type { SalesFeedFailure, SalesFeedResult } from './sales-feed';

/**
 * Creating our scripts at a platform with the agency's key (ADR 0161 § 9). One script of the platform holds one branch
 * of one step: the key creates no sequence, so the order and the branches stay in Impera. Nothing here sends a message.
 */
interface PlatformScriptDraft {
  /** Unique inside one creation: what finds the script again when the platform's answer was lost. */
  readonly name: string;
  readonly text: string;
  readonly mediaRefs: readonly string[];
  /** Minor units, VAT included; 0 for an offered step. */
  readonly priceMinor: number;
  readonly currency: Currency;
}

type PlatformScriptsCreation =
  /** Every script exists; the platform's ids, in the order asked. */
  | { readonly kind: 'created'; readonly refs: readonly string[] }
  /** Nothing was created. `index` is the draft the platform refused, `null` when it does not say. */
  | { readonly kind: 'refused'; readonly index: number | null; readonly code: string }
  /** Nothing was created: more scripts than one creation takes, seen before any call. */
  | { readonly kind: 'too_many'; readonly max: number }
  /** Nothing was created: the key was refused, lacks the right, or was asked too much. */
  | { readonly kind: 'failed'; readonly failure: SalesFeedFailure }
  /** The answer was lost or unreadable: the scripts may exist. Never asked again before `findCreatedScripts`. */
  | { readonly kind: 'unknown' };

export interface ListedPlatformScript {
  readonly ref: string;
  readonly name: string;
  /** ISO, UTC. */
  readonly createdAt: string;
}

export interface PlatformScriptsWriter {
  /** All or nothing, in one call. */
  create(platformModelId: string, drafts: readonly PlatformScriptDraft[]): Promise<PlatformScriptsCreation>;
  /** Every script the platform has for the model. */
  list(platformModelId: string): Promise<SalesFeedResult<readonly ListedPlatformScript[]>>;
  /** Takes one of ours away; one already gone counts as done. */
  remove(platformModelId: string, ref: string): Promise<SalesFeedResult<null>>;
}

/** Around the call: its own length, and what the platform's clock and ours may differ by. */
const CLOCK_MARGIN_MS = 5 * 60_000;

export type CreatedScriptsSearch =
  | { readonly kind: 'found'; readonly refs: readonly string[] }
  /** None of them exists: the creation can be asked again. */
  | { readonly kind: 'absent' }
  /** Some only, two of the same name, or another one made at that moment: a person looks, Impera guesses nothing (ADR 0161 § 6). */
  | { readonly kind: 'unclear' };

/**
 * After a lost answer: whether the creation went through, from the platform's list. Only the scripts created around the
 * call count, and none Impera already holds. A script of that moment under another name makes it `unclear`, never
 * `absent`: a name the platform rewrote must not have everything created twice.
 */
export function findCreatedScripts(
  names: readonly string[],
  listed: readonly ListedPlatformScript[],
  asked: { readonly at: Date; readonly knownRefs: ReadonlySet<string> },
): CreatedScriptsSearch {
  const around = listed.filter(
    (script) =>
      Math.abs(Date.parse(script.createdAt) - asked.at.getTime()) <= CLOCK_MARGIN_MS &&
      !asked.knownRefs.has(script.ref),
  );
  if (around.length === 0) return { kind: 'absent' };
  const matches = names.map((name) => around.filter((script) => script.name === name));
  const refs = matches.flatMap((found) => found.map((script) => script.ref));
  const oneEach = matches.every((found) => found.length === 1) && new Set(refs).size === names.length;
  return oneEach ? { kind: 'found', refs } : { kind: 'unclear' };
}

const OUR_SCRIPT_PREFIX = 'impera:';

/**
 * The number of a script of ours created with the key (ADR 0161 § 12): the platform holds its branches one by one and
 * has none for the whole.
 */
export const ourScriptRef = (preparedScriptId: string): string => `${OUR_SCRIPT_PREFIX}${preparedScriptId}`;

export const isOurScriptRef = (scriptRef: string): boolean => scriptRef.startsWith(OUR_SCRIPT_PREFIX);
