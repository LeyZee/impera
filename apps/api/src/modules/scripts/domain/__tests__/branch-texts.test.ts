import type { BranchTextsDraft, PreparedBranch, PreparedScriptContent } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { branchTextsOf, branchToWrite, exampleOf, textsFaults } from '../branch-texts';

/** Invented keys: a UUID per step and branch, readable in a failure. */
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function branch(n: number, over: Partial<PreparedBranch> = {}): PreparedBranch {
  return {
    key: key(n),
    condition: null,
    teaser: `Teaser inventé ${String(n)}`,
    offerText: `Offre inventée ${String(n)}`,
    media: [{ ref: `m${String(n)}` }],
    afterMedia: { justAfter: '', unread: '', readNotBought: '' },
    priceMinor: 0,
    currency: 'EUR',
    ...over,
  };
}

function script(steps: PreparedBranch[][]): PreparedScriptContent {
  return {
    name: 'Soirée inventée',
    description: 'Un soir de pluie, chez elle.',
    moment: 'night',
    steps: steps.map((branches, at) => ({ key: key(900 + at), rhythm: 3, branches })),
  };
}

const draft = (over: Partial<BranchTextsDraft> = {}): BranchTextsDraft => ({
  teaser: 'Je sors de la douche',
  offerText: 'Regarde ce que je te garde',
  justAfter: 'Alors ?',
  unread: 'Tu ne l’as pas encore ouvert…',
  readNotBought: 'Tu hésites encore ?',
  ...over,
});

describe('the branch Lyah writes (« Écrire les textes », ADR 0100)', () => {
  it('finds the branch, its step and whether it sells, with the first branch of the other steps around it', () => {
    const content = script([
      [branch(1)],
      [
        branch(2, { priceMinor: 900 }),
        branch(3, { priceMinor: 1500, condition: { kind: 'text', text: 'S’il aime le rouge' } }),
      ],
    ]);
    const target = branchToWrite(content, key(3));
    expect(target?.step).toBe(2);
    expect(target?.paid).toBe(true);
    expect(target?.condition).toBe('S’il aime le rouge');
    expect(target?.steps.map((step) => [step.number, step.paid, step.offerText])).toEqual([
      [1, false, 'Offre inventée 1'],
      [2, true, 'Offre inventée 3'],
    ]);
  });

  it('never gives Lyah an amount: a spending rule is said in words, a single branch has no condition', () => {
    const content = script([
      [branch(1, { condition: { kind: 'text', text: 'ignorée' } })],
      [
        branch(2, { priceMinor: 900 }),
        branch(3, {
          priceMinor: 900,
          condition: {
            kind: 'structured',
            rule: { kind: 'spent_at_least', amountMinor: 4242, currency: 'EUR' },
          },
        }),
      ],
    ]);
    expect(branchToWrite(content, key(1))?.condition).toBeNull();
    const condition = branchToWrite(content, key(3))?.condition ?? '';
    expect(condition).not.toMatch(/\d/u);
    expect(JSON.stringify(branchToWrite(content, key(3))?.steps)).not.toMatch(/900|4242/u);
  });

  it('knows no branch outside the script', () => {
    expect(branchToWrite(script([[branch(1)]]), key(77))).toBeNull();
  });

  it('refuses a text that carries a price, and one the persona blocks', () => {
    expect(textsFaults(draft(), [])).toEqual([]);
    expect(textsFaults(draft({ offerText: 'Seulement 12 € pour toi' }), [])).toEqual(['price']);
    expect(textsFaults(draft({ unread: 'pour 9,90 euros' }), [])).toEqual(['price']);
    expect(textsFaults(draft({ teaser: '$15 ce soir' }), [])).toEqual(['price']);
    expect(textsFaults(draft({ offerText: 'rien que douze euros pour toi' }), [])).toEqual(['price']);
    expect(textsFaults(draft(), ['never_say'])).toEqual(['blocked']);
    // A number that is not money stays: « 2 photos », « 23 h ».
    expect(textsFaults(draft({ offerText: 'Mes 2 photos de 23 h' }), [])).toEqual([]);
  });

  it('keeps the two reminders of a sale for a paid branch only', () => {
    expect(branchTextsOf(draft(), true).afterMedia).toEqual({
      justAfter: 'Alors ?',
      unread: 'Tu ne l’as pas encore ouvert…',
      readNotBought: 'Tu hésites encore ?',
    });
    expect(branchTextsOf(draft(), false).afterMedia).toEqual({
      justAfter: 'Alors ?',
      unread: '',
      readNotBought: '',
    });
  });

  it('reads one of her scripts as an example, its first branch per step, without its prices', () => {
    const example = exampleOf(
      script([
        [branch(1)],
        [
          branch(2, {
            priceMinor: 1234,
            afterMedia: { justAfter: 'Et là ?', unread: '', readNotBought: '' },
          }),
        ],
      ]),
    );
    expect(example).toContain('Script « Soirée inventée »');
    expect(example).toContain('Étape 2, payante');
    expect(example).toContain('Juste après : Et là ?');
    expect(example).not.toContain('1234');
    expect(example).not.toContain('Pas lu');
  });
});
