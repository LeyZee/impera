import type { ContentStock, TrophyCase } from '@impera/contracts';

import { herRings, unitsOf } from '@/stock/model';

/** Her streak of days under her name; nothing before the second day: one day is no streak. */
export function streakWords(read: TrophyCase | undefined): string | null {
  const days = read?.streaks.find((one) => one.kind === 'day')?.current ?? 0;
  return days < 2 ? null : `${String(days)} jours de suite`;
}

/** What she has most of ahead, in one line: « 12 séances d’avance ». */
export function aheadWords(stock: ContentStock): string {
  const most = herRings(stock).toSorted((a, b) => b.stockUnits - a.stockUnits)[0];
  return most === undefined || most.stockUnits === 0
    ? 'Rien d’avance pour l’instant'
    : `${unitsOf(most.category, most.stockUnits)} d’avance`;
}
