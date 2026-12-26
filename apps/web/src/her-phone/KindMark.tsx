import type { DropCategory } from '@impera/contracts';
import type { JSX } from 'react';

import { CategoryIcon } from '@/screens/content/CategoryIcon';

/** A content's drawing in the square of a row: its colour stays on the drawing alone. */
export function KindMark({ category }: { category: DropCategory }): JSX.Element {
  return (
    <span className="hp-mark" aria-hidden="true">
      <CategoryIcon category={category} size="bare" />
    </span>
  );
}
