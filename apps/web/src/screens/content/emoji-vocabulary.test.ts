import { CREATOR_REPLIES_EMOJI, CREATOR_TASK_CATEGORY_EMOJI } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { CATEGORY_EMOJIS } from './model';

import { MOMENT_EMOJIS } from '@/creators/scripts/model';
import { DESIRE_BAND_EMOJIS } from '@/screens/tracking/view';

/** Lyah's sign, never a category's (audit des icônes, 06/12). */
const LYAH = ['✨', '✦'];

/** Every emoji that names a kind of thing on her screens, with where it comes from. */
const VOCABULARY: readonly (readonly [string, string])[] = [
  ...Object.entries(CATEGORY_EMOJIS).map(([key, emoji]) => [emoji, `content:${key}`] as const),
  ...Object.entries(CREATOR_TASK_CATEGORY_EMOJI).map(([key, emoji]) => [emoji, `task:${key}`] as const),
  [CREATOR_REPLIES_EMOJI, 'replies'],
  ...Object.entries(MOMENT_EMOJIS).map(([key, emoji]) => [emoji, `moment:${key}`] as const),
  ...Object.entries(DESIRE_BAND_EMOJIS).map(([key, emoji]) => [emoji, `desire:${key}`] as const),
];

describe('the emojis of the categories (one emoji, one meaning)', () => {
  it('never gives one emoji to two kinds of thing', () => {
    const owners = new Map<string, string[]>();
    for (const [emoji, owner] of VOCABULARY) owners.set(emoji, [...(owners.get(emoji) ?? []), owner]);
    const shared = [...owners.entries()].filter(([, names]) => names.length > 1);
    expect(shared).toEqual([]);
  });

  it('never uses the sign of Lyah', () => {
    expect(VOCABULARY.filter(([emoji]) => LYAH.includes(emoji))).toEqual([]);
  });
});
