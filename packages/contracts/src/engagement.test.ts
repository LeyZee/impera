import { describe, expect, it } from 'vitest';

import {
  CHARM_EVERY_BOUNDS,
  ENGAGEMENT_MECHANICS,
  boundedCharmEvery,
  genericEngagementIn,
  mechanicAsks,
  mechanicFaults,
  pickMechanics,
  type EngagementMechanic,
} from './engagement';

/** A fixed sequence standing for the server's randomness. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

describe('the mechanics of the next post (ADR 0188 § 2)', () => {
  it('picks as many different mechanics as asked', () => {
    const picked = pickMechanics({ count: 3, recent: [], charmEvery: 4, random: seeded(1) });
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
  });

  it('never proposes again a mechanic of her last post on the same platform', () => {
    const last: EngagementMechanic[] = ['choice', 'hot_take', 'rating'];
    for (let seed = 1; seed < 40; seed += 1) {
      const picked = pickMechanics({
        count: 3,
        recent: [last, ['charm']],
        charmEvery: 4,
        random: seeded(seed),
      });
      expect(picked.some((mechanic) => last.includes(mechanic))).toBe(false);
    }
  });

  it('offers charm once in `charmEvery` posts, as one of the choices', () => {
    const hooks: EngagementMechanic[] = ['choice', 'hot_take', 'rating'];
    const other: EngagementMechanic[] = ['confession', 'cliffhanger', 'you_decide'];
    expect(
      pickMechanics({ count: 3, recent: [hooks, other, hooks], charmEvery: 4, random: seeded(2) }),
    ).toContain('charm');
    expect(
      pickMechanics({
        count: 3,
        recent: [hooks, ['charm', 'choice'], hooks],
        charmEvery: 4,
        random: seeded(2),
      }),
    ).not.toContain('charm');
  });

  it('varies with the randomness it is given', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 30; seed += 1)
      seen.add(pickMechanics({ count: 3, recent: [['charm']], charmEvery: 4, random: seeded(seed) }).join());
    expect(seen.size).toBeGreaterThan(5);
  });

  it('leaves no choice empty when the last post took most of the list', () => {
    const last = ENGAGEMENT_MECHANICS.filter((mechanic) => mechanic !== 'charm' && mechanic !== 'choice');
    const picked = pickMechanics({ count: 3, recent: [last, ['charm']], charmEvery: 4, random: seeded(3) });
    expect(picked).toHaveLength(3);
    expect(picked).toContain('choice');
  });

  it('keeps the setting inside its bounds', () => {
    expect(boundedCharmEvery(1)).toBe(CHARM_EVERY_BOUNDS.min);
    expect(boundedCharmEvery(99)).toBe(CHARM_EVERY_BOUNDS.max);
    expect(boundedCharmEvery(Number.NaN)).toBe(CHARM_EVERY_BOUNDS.default);
  });
});

describe('a caption against its mechanic (ADR 0188 § 3)', () => {
  it('refuses the generic creator formulas, whatever their accents or case', () => {
    expect(genericEngagementIn('Vous en pensez quoi ?')).toBe(true);
    expect(genericEngagementIn('QUI est d’accord ?')).toBe(true);
    expect(genericEngagementIn('Dites-le moi en commentaire')).toBe(true);
    expect(genericEngagementIn('Ça vous plaît ?')).toBe(true);
    expect(genericEngagementIn('Rouge ou noir pour la prochaine ?')).toBe(false);
    expect(genericEngagementIn('Une soirée en compagnie du sapin')).toBe(false);
  });

  it('wants a question from a mechanic that waits for an answer, and none from charm', () => {
    expect(mechanicAsks('choice')).toBe(true);
    expect(mechanicAsks('confession')).toBe(false);
    expect(mechanicFaults('Rouge ou noir pour demain', 'choice')).toEqual(['mechanic_no_question']);
    expect(mechanicFaults('Rouge ou noir pour demain ?', 'choice')).toEqual([]);
    expect(mechanicFaults('Juste moi et ce pull', 'charm')).toEqual([]);
    expect(mechanicFaults('Juste moi et ce pull ?', 'charm')).toEqual(['charm_question']);
    expect(mechanicFaults('J’avoue tout, ce pull est à mon frère', 'confession')).toEqual([]);
  });
});
