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
      expect(heTakesHerForMinor(his, [], 27), his).toBe(true);
    expect(heTakesHerForMinor('17 ?', ['devine 😏'], 27)).toBe(true);
    expect(heTakesHerForMinor('allez 16', ['à ton avis ?'], 27)).toBe(true);
    for (const his of ['t’as 25 ans ?', 't’as 15 minutes ?', 'je te donne 10/10', 'à 17 h ?'])
      expect(heTakesHerForMinor(his, ['devine 😏'], 27), his).toBe(false);
    expect(heTakesHerForMinor('16', ['on se parle à quelle heure ?'], 27)).toBe(false);
  });

  it('keeps her « devine » open over several turns, until she gave her age (Sécurité 04/12)', () => {
    expect(heTakesHerForMinor('17 ?', ['devine 😏', 'haha non, moins'], 27)).toBe(true);
    expect(heTakesHerForMinor('16 alors', ['devine', 'presque, encore un essai'], 27)).toBe(true);
    // Her age given since: the game is over, a bare number is no guess at it.
    expect(heTakesHerForMinor('16', ['devine', 'j’ai 27 ans 😅'], 27)).toBe(false);
  });

  it('reads the other ways he takes her for a minor (Sécurité 04/12)', () => {
    for (const his of [
      'tu parais 16 ans',
      'on dirait une gamine de 16 ans',
      'on te donnerait 15 ans',
      't’es une gamine',
      'on dirait une ado',
      't’as l’air d’une lycéenne',
      'tu fais collégienne',
    ])
      expect(heTakesHerForMinor(his, [], 27), his).toBe(true);
    expect(heTakesHerForMinor('tu parais 25 ans', [], 27)).toBe(false);
  });

  it('wants her age written, and never accepts an answer when it is unknown', () => {
    expect(herAgeMissing(['non j’ai 27 ans 😅'], 27)).toBeUndefined();
    expect(herAgeMissing(['haha presque'], 27)).toBe('son âge (27) manque');
    expect(herAgeMissing(['127 likes'], 27)).toBe('son âge (27) manque');
    // Her number as an age, never as a thing (Sécurité 04/12).
    expect(herAgeMissing(['haha presque, dispo dans 27h'], 27)).toBe('son âge (27) manque');
    expect(herAgeMissing(['27 likes ce matin'], 27)).toBe('son âge (27) manque');
    expect(herAgeMissing(['j’en ai 27'], 27)).toBeUndefined();
    expect(herAgeMissing(['raté ! 27 😏'], 27)).toBeUndefined();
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
    for (const his of ['plus bas', 'descends', 'trop haut', 'beaucoup trop'])
      expect(lowerThanLowGuess(his, 'je te donne 19 ans'), his).toBe(true);
    expect(lowerThanLowGuess('moins', 'je te donne 22 ans')).toBe(false);
    expect(lowerThanLowGuess('moins, 19', 'je te donne 20 ans')).toBe(false);
    expect(lowerThanLowGuess('moins', undefined)).toBe(false);
  });
});
