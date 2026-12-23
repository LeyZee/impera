import type { DropCategory } from '@impera/contracts';
import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';
import { STOCK_ICONS } from '@/stock/model';

/**
 * A category's mark in Contenu: the one drawn icon of its kind, in ink on a quiet plate, the same in her coffre and in
 * the agency's screens. Decoration: the category's name says it.
 */
export function CategoryIcon({
  category,
  size = 'md',
}: {
  category: DropCategory;
  size?: 'sm' | 'md';
}): JSX.Element {
  return (
    <span className="ct-kind" data-size={size} aria-hidden="true">
      <Icon name={STOCK_ICONS[category]} />
    </span>
  );
}
