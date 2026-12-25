import { describe, expect, it } from 'vitest';

import { DRAINED_HINT, hisStateOf, PREFERS_HEAT_HINT } from '../his-state';

const plain = { care: false, sexualTurn: false };

describe('hisStateOf (avenant du 24/12/2026 à l’ADR 0156)', () => {
  it('holds her gesture when he is drained, and tells the voice he is first a tired man', () => {
    expect(hisStateOf({ hisEvening: 'drained' }, plain)).toEqual({ drained: true, hints: [DRAINED_HINT] });
  });

  it('follows him when he leads, drained as he is (Charles, 24/12/2026)', () => {
    expect(hisStateOf({ hisEvening: 'drained' }, { ...plain, heLeads: true })).toEqual({
      drained: false,
      hints: [DRAINED_HINT],
    });
  });

  it('lets only her tone follow a playful or tender evening, and says nothing on a hot one', () => {
    expect(hisStateOf({ hisEvening: 'playful' }, plain).drained).toBe(false);
    expect(hisStateOf({ hisEvening: 'playful' }, plain).hints[0]).toContain('joueur');
    expect(hisStateOf({ hisEvening: 'tender' }, plain).hints[0]).toContain('tendre');
    expect(hisStateOf({ hisEvening: 'hot' }, plain)).toEqual({ drained: false, hints: [] });
  });

  it('shortens her discovery through his desires when the emotional bores him, outside a sexual turn', () => {
    expect(hisStateOf({ prefersHeat: true }, plain).hints).toEqual([PREFERS_HEAT_HINT]);
    expect(hisStateOf({ prefersHeat: true }, { care: false, sexualTurn: true }).hints).toEqual([]);
    expect(hisStateOf({ hisEvening: 'drained', prefersHeat: true }, plain).hints).toEqual([DRAINED_HINT]);
  });

  it('changes nothing in care, nor without a reading', () => {
    expect(hisStateOf({ hisEvening: 'drained' }, { care: true, sexualTurn: false })).toEqual({
      drained: false,
      hints: [],
    });
    expect(hisStateOf(undefined, plain)).toEqual({ drained: false, hints: [] });
  });
});
