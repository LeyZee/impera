import type { StockCategory } from '@impera/contracts';
import type { JSX } from 'react';

import { STOCK_NAMES, fillOf, ringSub, ringValue } from './model';

import { CategoryIcon } from '@/screens/content/CategoryIcon';
import { NeonRing } from '@/shell/figures/neon/Neon';

import './stock.css';

/** One kind of what she has ahead: its ring, its name, how many. What it opens is its screen's (`st-use`). */
export function HerRing({
  category,
  scriptsAsked,
  glow = 'full',
}: {
  category: StockCategory;
  scriptsAsked: number;
  /** `never` where the screen's own curve already holds the light. */
  glow?: 'full' | 'never';
}): JSX.Element {
  const sub = herRingSub(category, scriptsAsked);
  return (
    <>
      <NeonRing className="st-use__draw" share={fillOf(category) / 100} label={sub} glow={glow}>
        {ringValue(category)}
      </NeonRing>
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
