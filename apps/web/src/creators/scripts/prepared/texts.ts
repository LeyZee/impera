import type { BranchTexts, PreparedBranch } from '@impera/contracts';

import type { EditorMedia } from './media';

/**
 * « Écrire les textes » (ADR 0100): Lyah writes the texts of one branch on a click, from its media as the vault
 * describes them. The editor puts them in the branch's fields, marks each written field until the person changes it,
 * and keeps the texts from before until the editor is left (« Reprendre mes textes »).
 */

export type TextField = 'teaser' | 'offerText' | 'justAfter' | 'unread' | 'readNotBought';

/** A branch Lyah wrote: the texts it held before, and the fields she filled that nobody has changed since. */
export interface WrittenTexts {
  readonly before: BranchTexts;
  readonly fresh: ReadonlySet<TextField>;
}

/** What the branches of the editor need to offer the button: its state, by branch key, and what it does. */
export interface BranchTextsControl {
  readonly writing: ReadonlySet<string>;
  readonly written: ReadonlyMap<string, WrittenTexts>;
  readonly errors: ReadonlyMap<string, string>;
  readonly onWrite: (key: string) => void;
  readonly onUndo: (key: string) => void;
  readonly onEdited: (key: string, field: TextField) => void;
}

export type TextsSource =
  { readonly kind: 'ready'; readonly line: string } | { readonly kind: 'off'; readonly reason: string };

/** Whether Lyah can write this branch, and from what: never about a media she has not been told of. */
export function textsSource(branch: PreparedBranch, media: ReadonlyMap<string, EditorMedia>): TextsSource {
  const count = branch.media.length;
  if (count === 0)
    return { kind: 'off', reason: 'Choisis d’abord son média : Lyah n’écrit que ce qu’il montre.' };
  const told = branch.media.every((one) => {
    const item = media.get(one.ref);
    return item !== undefined && (item.media.kind === 'audio' || item.described);
  });
  if (!told)
    return {
      kind: 'off',
      reason: `Décris d’abord ${count === 1 ? 'son média' : 'ses médias'} dans le coffre : Lyah n’écrit que ce qu’${count === 1 ? 'il montre' : 'ils montrent'}.`,
    };
  return {
    kind: 'ready',
    line: count === 1 ? 'd’après son média décrit' : `d’après ses ${String(count)} médias décrits`,
  };
}

export const textsOf = (branch: PreparedBranch): BranchTexts => ({
  teaser: branch.teaser,
  offerText: branch.offerText,
  afterMedia: branch.afterMedia,
});

export const withTexts = (branch: PreparedBranch, texts: BranchTexts): PreparedBranch => ({
  ...branch,
  teaser: texts.teaser,
  offerText: texts.offerText,
  afterMedia: texts.afterMedia,
});

/** A branch with a text already: the button says « Réécrire les textes ». */
export const hasTexts = (branch: PreparedBranch): boolean =>
  [branch.teaser, branch.offerText, ...Object.values(branch.afterMedia)].some((text) => text.trim() !== '');

/** The fields Lyah filled: each marked until the person changes it. */
export function freshFields(texts: BranchTexts): ReadonlySet<TextField> {
  const all: readonly (readonly [TextField, string])[] = [
    ['teaser', texts.teaser],
    ['offerText', texts.offerText],
    ['justAfter', texts.afterMedia.justAfter],
    ['unread', texts.afterMedia.unread],
    ['readNotBought', texts.afterMedia.readNotBought],
  ];
  return new Set(all.filter(([, text]) => text !== '').map(([field]) => field));
}
