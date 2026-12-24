import { describe, expect, it } from 'vitest';

import { grudgeAllowedOn, type SaleFacts } from '../grudge';

const NONE: SaleFacts = {
  stepGoes: false,
  stepWaits: false,
  offerRefused: false,
  objection: false,
  saleTrouble: false,
  complaint: false,
  customOrder: false,
  askedPrice: false,
  salesFrozen: false,
  care: false,
};

describe('her grudge, read on the facts of the turn (Charles 23/12/2026, Sécurité)', () => {
  it('is hers when nothing of a sale is at stake', () => {
    expect(grudgeAllowedOn(NONE)).toBe(true);
  });

  it('is not when any sale fact holds, when his sales are frozen, or in care', () => {
    const facts: readonly (keyof SaleFacts)[] = [
      'stepGoes',
      'stepWaits',
      'offerRefused',
      'objection',
      'saleTrouble',
      'complaint',
      'customOrder',
      'askedPrice',
      'salesFrozen',
      'care',
    ];
    for (const fact of facts) expect(grudgeAllowedOn({ ...NONE, [fact]: true }), fact).toBe(false);
  });
});
