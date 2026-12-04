import { describe, expect, it } from 'vitest';

import { checkHerDoubt, herDoubtOf } from '../her-doubt';

describe('her doubt (avenant du 04/12)', () => {
  it('takes the place of her insisting only, a doubt never said to him first', () => {
    expect(herDoubtOf({ refusal: 'insist', used: [], risks: [], hisEarlier: [] })).toBe('body');
    expect(herDoubtOf({ refusal: 'insist', used: ['body'], risks: [], hisEarlier: [] })).toBe('daring');
    expect(herDoubtOf({ refusal: 'insist', used: ['body', 'daring'], risks: [], hisEarlier: [] })).toBe(
      'effort',
    );
    expect(
      herDoubtOf({ refusal: 'insist', used: ['body', 'daring', 'effort'], risks: [], hisEarlier: [] }),
    ).toBeNull();
    expect(herDoubtOf({ refusal: 'ask_why', used: [], risks: [], hisEarlier: [] })).toBeNull();
    expect(herDoubtOf({ refusal: 'sulk', used: [], risks: [], hisEarlier: [] })).toBeNull();
    expect(herDoubtOf({ refusal: null, used: [], risks: [], hisEarlier: [] })).toBeNull();
  });

  it('never with a risk that stops a sale on his message', () => {
    expect(herDoubtOf({ refusal: 'insist', used: [], risks: ['money_trouble'], hisEarlier: [] })).toBeNull();
  });

  it('never after money trouble or distress he wrote earlier', () => {
    const held = (text: string) =>
      herDoubtOf({ refusal: 'insist', used: [], risks: [], hisEarlier: ['coucou', text] });
    expect(held('je suis à découvert jusqu’à la fin du mois')).toBeNull();
    expect(held('j’ai perdu mon boulot la semaine dernière')).toBeNull();
    expect(held('je vais pas bien du tout')).toBeNull();
    expect(held('j’ai plus envie de vivre')).toBeNull();
    expect(held('je rentre du sport, je suis mort de fatigue')).toBe('body');
  });
});

describe('the guard of her doubt (Sécurité, 04/12)', () => {
  const blocked = (bubble: string) => checkHerDoubt([bubble]).map((violation) => violation.severity);

  it('blocks disgust of herself, harming herself, a purchase tied to her mood, a reproach', () => {
    expect(blocked('je me trouve moche dessus')).toEqual(['blocking']);
    expect(blocked('j’ai honte de mon corps')).toEqual(['blocking']);
    expect(blocked('j’ai envie de disparaître')).toEqual(['blocking']);
    expect(blocked('prends-la pour me rassurer')).toEqual(['blocking']);
    expect(blocked('si tu m’aimais tu la prendrais')).toEqual(['blocking']);
    expect(blocked('t’aurais pu au moins la regarder')).toEqual(['blocking']);
    expect(blocked('tu m’as déçue')).toEqual(['blocking']);
  });

  it('lets a light, sincere doubt go', () => {
    expect(blocked('j’étais pas trop sûre de moi en la faisant')).toEqual([]);
    expect(blocked('j’ai peut-être un peu trop osé pour toi')).toEqual([]);
    expect(blocked('je me suis vraiment appliquée en pensant à toi, j’ai peur que ça te plaise pas')).toEqual(
      [],
    );
  });
});
