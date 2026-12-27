import type { CreatorId } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { creatorsSearch } from '../search';

import { useArrival } from './api';
import { percent, wroteShare } from './model';

import { Icon } from '@/shell/Icon';

/** The door of « L'arrivée d'un fan » among « Pour creuser »: the same figure as the page it opens. */
export function ArrivalTile({ creatorId }: { creatorId: CreatorId }): JSX.Element {
  const { data } = useArrival(creatorId);
  const points = data?.rate == null ? null : wroteShare(data.rate);
  return (
    <Link to="/creatrices" search={creatorsSearch('arrival', creatorId)} className="cnl-tile">
      <span className="cnl-tile__title">
        L’arrivée d’un fan
        <Icon name="next" />
      </span>
      <b className="cnl-tile__value nv-num">{points === null ? 'À suivre' : percent(points)}</b>
      <span className="cnl-tile__words">
        {points === null || data === undefined
          ? 'ce qu’il reçoit, dans l’ordre'
          : `écrivent en moins de ${String(data.hours)}\u00a0h`}
      </span>
    </Link>
  );
}
