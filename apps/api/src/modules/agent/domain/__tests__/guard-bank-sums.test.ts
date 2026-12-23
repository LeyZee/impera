import { describe, expect, it } from 'vitest';

import { bankSumSentencesOf, checkVoiceOutput, DEFAULT_GUARD_SETTINGS, type GuardContext } from '../guards';

// An invented bank reply (CLAUDE.md: no real creator wording, no method value in the repo).
const REPLY =
  'Tu penses que si j’étais mannequin, je poserais pour 50 € ? / Avec mon agenda, ce serait plutôt 3 000 € la journée 😏 / Pas le tarif d’un catalogue de supermarché';
const picked: GuardContext = { bankSumSentences: bankSumSentencesOf(REPLY), fanAskedPrice: true };

const priceCut = (bubbles: string[], context: GuardContext): boolean =>
  checkVoiceOutput(bubbles, DEFAULT_GUARD_SETTINGS, context).some((v) => v.code === 'price_outside_offer');

describe('sums of the bank reply picked for his objection (Charles 23/12)', () => {
  it('keeps only the sentences that write a sum', () => {
    expect(bankSumSentencesOf(`Le prix, c’est le prix / ${REPLY}`)).toHaveLength(2);
  });

  it.each([
    [['Tu penses que si j’étais mannequin, je poserais pour 50 € ?']],
    [['Si j’étais mannequin, tu penses vraiment que je poserais pour 50 € ?']],
    [['Avec mon agenda, ce serait plutôt 3 000 € la journée 😏']],
    [REPLY.split(' / ')],
  ])('lets her say them in the same turn of phrase: %j', (bubbles) => {
    expect(priceCut(bubbles, picked)).toBe(false);
  });

  it.each([
    [['50 € et je viens']],
    [['ok 50 € pour la vidéo, rien que pour toi']],
    [['je te fais une vidéo perso pour 50 €, si j’étais mannequin je poserais']],
    [['Tu penses que si j’étais mannequin, je poserais pour 40 € ?']],
    [['je te débloque la vidéo pour 50 € ce soir si tu veux mon cœur']],
    // Sécurité on #1338: a word that sells, or a sum glued to a sentence of the reply that bears none.
    [['pour toi c’est plutôt 3 000 € la vidéo, avec mon agenda']],
    [['avec mon agenda, ce serait plutôt 3 000 € la journée, la vidéo aussi']],
    [['pas le tarif d’un catalogue de supermarché, c’est 3 000 €']],
  ])('still cuts a price, an agreement, a custom or another sum: %j', (bubbles) => {
    expect(priceCut(bubbles, picked)).toBe(true);
  });

  it('passes nothing without a picked reply', () => {
    expect(
      priceCut(['Tu penses que si j’étais mannequin, je poserais pour 50 € ?'], { fanAskedPrice: true }),
    ).toBe(true);
  });
});
