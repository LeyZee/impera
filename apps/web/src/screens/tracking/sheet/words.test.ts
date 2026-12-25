import { describe, expect, it } from 'vitest';

import {
  lastVisitWords,
  missedWords,
  offersWords,
  prefersWords,
  pricesWords,
  purchaseLine,
  standingWords,
  usualTimeWords,
} from './words';

const PARIS = 'Europe/Paris';

describe('his sheet in words (écran Messages, 24/12)', () => {
  it('says what he is worth, and nothing rather than a word that says nothing', () => {
    const standing = { spentMinor: 5_000, lastPurchaseAt: null };
    expect(standingWords({ ...standing, tier: 'very_good' })).toBe('dépensés, très bon payeur');
    expect(standingWords({ ...standing, tier: null })).toBe('dépensés');
    expect(standingWords({ ...standing, spentMinor: 0, tier: 'new' })).toBe('Nouveau');
    expect(standingWords({ ...standing, spentMinor: 0, tier: null })).toBeNull();
  });

  it('says his last visit, a date with its article once it is old', () => {
    const now = new Date('2026-12-25T12:00:00Z');
    expect(lastVisitWords('2026-12-25T11:59:50Z', now)).toBe('Passé sur Reveal à l’instant');
    expect(lastVisitWords('2026-12-22T11:00:00Z', now)).toBe('Passé sur Reveal il y a 3\u00a0j');
    expect(lastVisitWords('2026-11-16T11:00:00Z', now)).toBe('Passé sur Reveal le 16 nov.');
  });

  it('says since when it counts what was offered to him, in the singular when it is one', () => {
    expect(offersWords({ offered: 5, bought: 3 })).toBe(
      '3 achetés sur 5 proposés, depuis qu’Impera lit ses messages',
    );
    expect(offersWords({ offered: 1, bought: 0 })).toBe(
      '0 acheté sur 1 proposé, depuis qu’Impera lit ses messages',
    );
    expect(offersWords({ offered: 0, bought: 0 })).toBeNull();
  });

  it('says his prices, an average in whole euros', () => {
    expect(pricesWords({ min: 1_100, max: 3_300, average: 2_145 })).toBe(
      'De 11 à 33\u00a0€, 21\u00a0€ en moyenne',
    );
    expect(pricesWords({ min: 1_100, max: 1_100, average: 1_100 })).toBe('11\u00a0€ à chaque fois');
  });

  it('says a purchase on the reader’s clock, a Mass DM with its capitals', () => {
    const at = '2026-12-10T23:30:00.000Z';
    expect(purchaseLine({ at, type: 'ppv', amountMinor: 1_100 }, PARIS)).toBe(
      '11 déc., média privé, 11\u00a0€',
    );
    expect(purchaseLine({ at, type: 'mass_dm', amountMinor: 1_150 }, PARIS)).toBe(
      '11 déc., Mass DM, 11,50\u00a0€',
    );
  });

  it('says what he buys, when, and what he left', () => {
    expect(prefersWords({ media: 'video', bought: 5, of: 6 })).toBe('des vidéos, 5 sur 6');
    expect(usualTimeWords('night')).toBe('la nuit, après 23\u00a0h');
    expect(missedWords({ at: '2026-12-01T12:00:00.000Z', amountMinor: 1_300, media: null }, PARIS)).toBe(
      'Média à 13\u00a0€, le 1er déc.',
    );
  });
});
