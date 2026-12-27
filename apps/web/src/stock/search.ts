import { StockDropCategorySchema, type StockDropCategory } from '@impera/contracts';

/**
 * Mon coffre's address (recette L04-17): the view open is in it, so that a reload, the phone's « retour » or a link
 * brings her back into the category she was reading. `?categorie=<catégorie>`, or `?categorie=a-valider` for every
 * description to validate; anything else is the coffre itself.
 */
export interface StockSearch {
  readonly categorie?: StockDropCategory | 'a-valider';
}

export const TO_VALIDATE = 'a-valider';

export function parseStockSearch(search: Record<string, unknown>): StockSearch {
  const value = search['categorie'];
  if (value === TO_VALIDATE) return { categorie: TO_VALIDATE };
  const category = StockDropCategorySchema.safeParse(value);
  return category.success ? { categorie: category.data } : {};
}
