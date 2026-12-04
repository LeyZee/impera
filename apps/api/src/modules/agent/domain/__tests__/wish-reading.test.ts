import { describe, expect, it } from 'vitest';

import type { PlatformScriptView } from '../script-run';
import { playableScripts, scriptMeetsWish, wishItemsKept, wishKeyOf } from '../wish-reading';

// A made-up script, invented prices.
const SCRIPT: PlatformScriptView = {
  scriptRef: 'script-a',
  moment: 'night',
  description: 'Elle se prépare en lingerie noire et bas, puis le provoque',
  steps: [
    { stepRef: 'step-ref', kind: 'free', priceMinor: null, mediaRefs: [] },
    { stepRef: 'step-ref', kind: 'paid', priceMinor: 1_000, mediaRefs: [] },
  ],
  mediaValidated: true,
  descriptionValidated: true,
  touchesLimits: false,
};

describe('the agent’s reading of an envie (Envies des fans, 04/12)', () => {
  it('groups an envie said in other words, order, case and plural alike', () => {
    expect(wishKeyOf('Bas NOIRS')).toBe(wishKeyOf('des bas noir'));
    expect(wishKeyOf('noirs, les bas')).toBe(wishKeyOf('bas noirs'));
    expect(wishKeyOf('de la')).toBe('');
  });

  it('says a script covers an envie as the fantasy score would put it forward', () => {
    expect(scriptMeetsWish(SCRIPT, 'lingerie noire')).toBe(true);
    expect(scriptMeetsWish(SCRIPT, 'robe rouge')).toBe(false);
  });

  it('never keeps an envie of a forbidden theme', () => {
    expect(
      wishItemsKept({ outfits: ['lingerie noire'], desires: ['jeu de rôle prof-élève mineure'] }),
    ).toEqual({
      outfits: ['lingerie noire'],
      desires: [],
    });
  });

  it('keeps only the scripts the agent may ever offer', () => {
    expect(playableScripts([SCRIPT, { ...SCRIPT, scriptRef: 'b', descriptionValidated: false }])).toEqual([
      SCRIPT,
    ]);
  });
});
