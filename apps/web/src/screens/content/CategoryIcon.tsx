import type { DropCategory } from '@impera/contracts';
import type { JSX } from 'react';

import './content.css';

import { colorVars, useWeekColors, type ColorKind } from '@/screens/agenda/week-colors';
import '@/screens/agenda/week-card.css';
import { Icon } from '@/shell/Icon';
import { STOCK_ICONS } from '@/stock/model';

/** The Agenda's colour of each category; one it has none for (a gift, a vocal, a sale video) stays in grey ink. */
const KINDS: Readonly<Partial<Record<DropCategory, ColorKind>>> = {
  feed_shoot: 'feed_shoot',
  feed_video: 'feed_video',
  script: 'script',
  mass_dm: 'mass_dm',
  reveal_story: 'reveal_story',
  instagram_story: 'instagram',
  instagram_reel: 'instagram',
  instagram_post: 'instagram',
  telegram_post: 'telegram',
};

/**
 * A category's mark, the same in Contenu and in her coffre: the one drawn icon of its kind, in her Agenda's colour for
 * it (choice of 21/11) on a quiet plate; the colour stays on the icon alone. `bare`: the icon without its plate, beside
 * a name. Decoration: the category's name says it.
 */
export function CategoryIcon({
  category,
  size = 'md',
}: {
  category: DropCategory;
  size?: 'sm' | 'md' | 'bare';
}): JSX.Element {
  const { colors } = useWeekColors();
  const kind = KINDS[category];
  return (
    <span
      className={kind === undefined ? 'ct-kind' : 'wk-swatched ct-kind'}
      data-need={kind}
      data-size={size}
      style={kind === undefined ? undefined : colorVars([kind], colors)}
      aria-hidden="true"
    >
      <Icon name={category === 'custom_order' ? 'message' : STOCK_ICONS[category]} />
    </span>
  );
}
