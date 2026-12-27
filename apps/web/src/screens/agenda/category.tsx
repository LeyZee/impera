import { CREATOR_TASK_CATEGORY_LABELS, type CreatorTaskCategory } from '@impera/contracts';
import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';
import type { IconName } from '@/shell/icons';

/*
 * A category at a glance (Charles, 03/11, 18 h 25): a colour and a drawn icon in a tinted tile at the start of a row,
 * never a coloured bar on the edge of a card. The colour is `--ag-c` of `[data-cat]` (agenda.css); the icon is
 * decoration, the label is what is read. The emojis stay in her phone's calendar alone, which draws no icon.
 */

export const TASK_ICONS: Readonly<Record<CreatorTaskCategory, IconName>> = {
  shoot: 'shoot',
  live: 'live',
  post: 'publish',
  socials: 'web',
  appointment: 'place',
  personal: 'personal',
};

/** The tile of a category: its icon in its colour, hidden from a screen reader (the label says it). */
export function CategoryMark({
  category,
  size = 'md',
}: {
  category: CreatorTaskCategory;
  size?: 'sm' | 'md' | 'lg';
}): JSX.Element {
  return (
    <span className="ag-mark" data-cat={category} data-size={size} aria-hidden="true">
      <Icon name={TASK_ICONS[category]} size={size === 'sm' ? 16 : 20} />
    </span>
  );
}

export const categoryLabel = (category: CreatorTaskCategory): string =>
  CREATOR_TASK_CATEGORY_LABELS[category];
