import { describe, expect, it } from 'vitest';

import { missingText, ruleOf, ruleTextsOf, type RuleTexts } from './model';

/* Invented numbers: none is the agency's. */
const RULE: RuleTexts = {
  ...ruleTextsOf(null),
  scripts: '4',
  hours: '72',
  slowedMin: '10',
  slowedMax: '45',
  slowedDay: '3',
  dormantMin: '60',
  dormantMax: '180',
  dormantDay: '1',
};

describe('Créatrices › Compte › Time waster', () => {
  it('says why « Enregistrer » waits while a box is empty (recette 25/12)', () => {
    expect(missingText(ruleTextsOf(null))).toBeNull();
    expect(missingText({ ...RULE, hours: '' })).toBe('Remplis toutes les cases de la règle.');
    expect(missingText({ ...RULE, control: '20' })).toMatch(/quatre cases, ou aucune/u);
    expect(missingText(RULE)).toBeNull();
    expect(missingText({ ...RULE, control: '20', fans: '50', points: '5', gone: '7' })).toBeNull();
  });

  it('refuses a wait that ends before it starts', () => {
    const read = ruleOf({ ...RULE, slowedMin: '45', slowedMax: '10' });
    expect('problems' in read && Object.keys(read.problems)).toEqual(['slowedMax']);
    expect('settings' in ruleOf(RULE)).toBe(true);
  });
});
