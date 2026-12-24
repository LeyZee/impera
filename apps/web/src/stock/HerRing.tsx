import type { StockCategory } from '@impera/contracts';
import type { JSX } from 'react';

import { STOCK_NAMES, fillOf, ringSub } from './model';

import { CategoryIcon } from '@/screens/content/CategoryIcon';
import { Ring } from '@/shell/figures/figures';

import './stock.css';

/** One kind of what she has ahead: its ring, its name, how many. What it opens is its screen's (`st-use`). */
export function HerRing({
  category,
  scriptsAsked,
}: {
  category: StockCategory;
  scriptsAsked: number;
}): JSX.Element {
  const sub = herRingSub(category, scriptsAsked);
  const full = fillOf(category) >= 100;
  return (
    <>
      <Ring
        className="st-use__draw"
        share={fillOf(category) / 100}
        label={sub}
        colour={full ? 'var(--nv-success)' : 'var(--nv-ink)'}
      >
        {ringValue(category)}
      </Ring>
      <span className="st-use__name">
        <CategoryIcon category={category.category} size="bare" />
        {STOCK_NAMES[category.category]}
      </span>
      <span className="st-use__sub nv-num">{sub}</span>
    </>
  );
}

/** Under her ring: her scripts, none asked and none ready, wait on the agency, never on her (recette MOD-02). */
function herRingSub(category: StockCategory, scriptsAsked: number): string {
  if (category.category === 'script' && scriptsAsked === 0 && category.stockUnits === 0)
    return 'L’agence t’enverra tes scripts';
  return ringSub(category);
}

/** A ring's middle: its days of advance (« 14+ » past two weeks), or how many are ready. */
function ringValue(category: StockCategory): string {
  if (category.mode !== 'days') return String(category.stockUnits);
  const days = Math.floor(category.daysAhead ?? 0);
  return days >= 14 ? '14+' : `${String(days)} j`;
}
