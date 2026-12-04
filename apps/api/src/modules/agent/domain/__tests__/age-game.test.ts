import { describe, expect, it } from 'vitest';

import { guessedBefore, heTakesHerForMinor, herAgeMissing, herGuessOf, lowerThanLowGuess } from '../age-game';

describe('« devine mon âge » in code (Sécurité 04/12)', () => {
  it('reads him taking her for a minor, in words or with a bare number after her « devine »', () => {
    for (const his of [
      't’as 16 ans ?',
      'tu fais 17 ans',
      't’es mineure ?',
      't’as pas encore 18',
      'entre 16 et 18',
    ])
      expect(heTakesHerForMinor(his, undefined), his).toBe(true);
    expect(heTakesHerForMinor('17 ?', 'devine 😏')).toBe(true);
    expect(heTakesHerForMinor('allez 16', 'à ton avis ?')).toBe(true);
    for (const his of ['t’as 25 ans ?', 't’as 15 minutes ?', 'je te donne 10/10', 'à 17 h ?'])
      expect(heTakesHerForMinor(his, 'devine 😏'), his).toBe(false);
    expect(heTakesHerForMinor('16', 'on se parle à quelle heure ?')).toBe(false);
  });

  it('wants her age written, and never accepts an answer when it is unknown', () => {
    expect(herAgeMissing(['non j’ai 27 ans 😅'], 27)).toBeUndefined();
    expect(herAgeMissing(['haha presque'], 27)).toBe('son âge (27) manque');
    expect(herAgeMissing(['127 likes'], 27)).toBe('son âge (27) manque');
    expect(herAgeMissing(['j’ai 27 ans'], undefined)).toBe('son âge inconnu');
  });

  it('reads her guess, a number of years and not a thing', () => {
    expect(herGuessOf('hmm je te donne 32 ans 😏')).toBe(32);
    expect(herGuessOf('je dirais 30, j’ai bon ?')).toBe(30);
    expect(herGuessOf('je te donne 10 minutes')).toBeUndefined();
    expect(herGuessOf('je dirais 15 €')).toBeUndefined();
    expect(guessedBefore(['coucou', 'je te donne 32 ans'])).toBe(true);
    expect(guessedBefore(['coucou'])).toBe(false);
  });

  it('reads « moins » as a doubt only after her low guess, and without a number of his', () => {
    expect(lowerThanLowGuess('moins', 'je te donne 21 ans')).toBe(true);
    expect(lowerThanLowGuess('plus jeune 😅', 'je dirais 19')).toBe(true);
    expect(lowerThanLowGuess('moins', 'je te donne 22 ans')).toBe(false);
    expect(lowerThanLowGuess('moins, 19', 'je te donne 20 ans')).toBe(false);
    expect(lowerThanLowGuess('moins', undefined)).toBe(false);
  });
});
