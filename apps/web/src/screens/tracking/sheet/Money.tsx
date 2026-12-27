import type { FanStanding } from '@impera/contracts';
import type { JSX } from 'react';

import { euros } from '../flags-model';

import { standingWords } from './words';

/** What he is worth, facing his name: what he spent, his tier under it. */
export function Money({ standing }: { standing: FanStanding }): JSX.Element {
  return (
    <div className="nv-fan__side">
      <p className="nv-fan__name nv-num">
        {euros(standing.spentMinor)}
        <span className="sr-only"> dépensés</span>
      </p>
      <p className="fs-quiet">{standingWords(standing)}</p>
    </div>
  );
}
