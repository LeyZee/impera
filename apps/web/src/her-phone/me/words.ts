import type { ContentStock } from '@impera/contracts';

import { herRings, unitsOf } from '@/stock/model';

/** What she has most of ahead, in one line: « 12 séances d’avance ». */
export function aheadWords(stock: ContentStock): string {
  const most = herRings(stock).toSorted((a, b) => b.stockUnits - a.stockUnits)[0];
  return most === undefined || most.stockUnits === 0
    ? 'Rien d’avance pour l’instant'
    : `${unitsOf(most.category, most.stockUnits)} d’avance`;
}
