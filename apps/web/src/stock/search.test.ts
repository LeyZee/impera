import { describe, expect, it } from 'vitest';

import { parseStockSearch } from './search';

describe('Mon coffre’s address (recette L04-17)', () => {
  it('keeps a category or the descriptions to validate, and nothing else', () => {
    expect(parseStockSearch({ categorie: 'feed_video' })).toEqual({ categorie: 'feed_video' });
    expect(parseStockSearch({ categorie: 'a-valider' })).toEqual({ categorie: 'a-valider' });
    expect(parseStockSearch({ categorie: 'pas-une-categorie' })).toEqual({});
    expect(parseStockSearch({})).toEqual({});
  });
});
