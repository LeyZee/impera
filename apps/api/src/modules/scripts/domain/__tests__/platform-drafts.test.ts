import {
  PLATFORM_SCRIPT_NAME_MAX,
  PreparedScriptContentSchema,
  type PreparedScriptContent,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { platformDraftsOf } from '../platform-drafts';

const KEYS = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${String(n)}`);

const branch = (at: number, priceMinor: number) => ({
  key: KEYS[at],
  condition: null,
  teaser: 'Avant',
  offerText: `Offre ${String(at)}`,
  media: [{ ref: `media_${String(at)}_a` }, { ref: `media_${String(at)}_b` }],
  afterMedia: { justAfter: 'Après', unread: '', readNotBought: '' },
  priceMinor,
  currency: 'EUR',
});
const step = (at: number, branches: readonly object[]) => ({
  key: `00000000-0000-4000-9000-00000000000${String(at)}`,
  rhythm: 1,
  branches,
});
const script = (name: string, steps: readonly object[]): PreparedScriptContent =>
  PreparedScriptContentSchema.parse({ name, description: '', moment: 'both', steps });

describe('a script in preparation as the platform receives it', () => {
  it('makes one script per branch, in order, with the offer text, the media and the price', () => {
    const drafts = platformDraftsOf(
      script(' Essai ', [step(1, [branch(0, 0)]), step(2, [branch(1, 700), branch(2, 900)])]),
    );
    expect(drafts.map((draft) => draft.name)).toEqual([
      'Essai · étape 1',
      'Essai · étape 2 · branche 1',
      'Essai · étape 2 · branche 2',
    ]);
    expect(drafts[2]).toEqual({
      branchKey: KEYS[2],
      step: 1,
      name: 'Essai · étape 2 · branche 2',
      text: 'Offre 2',
      mediaRefs: ['media_2_a', 'media_2_b'],
      priceMinor: 900,
      currency: 'EUR',
    });
  });

  it('keeps the plain name of a script of one step', () => {
    expect(platformDraftsOf(script('Essai', [step(1, [branch(0, 0)])]))[0]?.name).toBe('Essai');
  });

  it('cuts a long name, never the step that tells two apart', () => {
    const long = 'a'.repeat(PLATFORM_SCRIPT_NAME_MAX);
    const names = platformDraftsOf(script(long, [step(1, [branch(0, 0)]), step(2, [branch(1, 700)])])).map(
      (draft) => draft.name,
    );
    expect(names.every((name) => name.length === PLATFORM_SCRIPT_NAME_MAX)).toBe(true);
    expect(names[0]?.endsWith(' · étape 1')).toBe(true);
    expect(new Set(names).size).toBe(2);
  });
});
