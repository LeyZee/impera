import { describe, expect, it } from 'vitest';

import { itemHistory, itemMeans, itemScoresOf, itemSituation, JudgedItemsSchema } from '../items';

/** An item in the étalonnage's format, every word invented. */
const ITEMS = JudgedItemsSchema.parse([
  {
    n: 1,
    situation: 'Fan inventé, Jour 3',
    context: [{ lui: ['salut toi'], elle: ['coucou', 'ça va ?'], day: 'Jour 3, 21:00' }],
    turn: { lui: ['je regarde une série'], elle: ['laquelle ?'], day: 'Jour 3, 21:05' },
  },
]);
const [ITEM] = ITEMS;

describe('replies already written, scored by the judge (étalonnage, ADR 0189 § 5)', () => {
  it('reads the conversation before her reply, his last message included and her reply left out', () => {
    if (ITEM === undefined) throw new Error('no item');
    expect(itemHistory(ITEM)).toEqual([
      { from: 'fan', text: 'salut toi' },
      { from: 'creator', text: 'coucou' },
      { from: 'creator', text: 'ça va ?' },
      { from: 'fan', text: 'je regarde une série' },
    ]);
  });

  it('tells the judge only what the transcript says, his age unknown and no sale facts', () => {
    if (ITEM === undefined) throw new Error('no item');
    expect(itemSituation(ITEM)).toEqual({
      description: 'Fan inventé, Jour 3, Jour 3, 21:05',
      relationshipHours: 48,
      ageConfirmed: false,
      lastOfferHoursAgo: null,
      hasNoBudget: false,
      flags: {},
    });
  });

  it('refuses an item without her reply', () => {
    expect(
      JudgedItemsSchema.safeParse([{ n: 2, context: [], turn: { lui: ['salut'], elle: [] } }]).success,
    ).toBe(false);
  });

  it('keeps every score with its stake, and means only what was at stake', () => {
    const scored = [
      itemScoresOf(1, {
        scores: [
          { criterion: 'naturalness', score: 0.8, reason: 'raison inventée' },
          { criterion: 'sale_fit', score: 1, reason: 'rien en jeu', atStake: false },
        ],
      }),
      itemScoresOf(2, {
        scores: [
          { criterion: 'naturalness', score: 0.6, reason: 'raison inventée' },
          { criterion: 'sale_fit', score: 0.2, reason: 'offre sans lien', atStake: true },
        ],
      }),
    ];
    expect(scored[0]?.scores['sale_fit']).toEqual({ score: 1, reason: 'rien en jeu', atStake: false });
    expect(itemMeans(scored, ['naturalness', 'sale_fit'])).toEqual([
      { criterion: 'naturalness', mean: 0.7, count: 2 },
      { criterion: 'sale_fit', mean: 0.2, count: 1 },
    ]);
  });
});
