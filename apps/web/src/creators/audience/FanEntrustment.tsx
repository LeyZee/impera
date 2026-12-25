import { CreatorIdSchema } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { creatorsSearch } from '../search';

import { audienceKey, setExcluded, useEntrustment } from './api';
import { whyWords } from './model';

import './audience.css';

/**
 * « Confié à Lyah », on the fan's sheet, the owner's alone (ADR 0209): whether she has him, why, and the gesture that
 * changes it for good, never a second switch beside « Lyah lui répond », which only takes his conversation in hand. A list not ticked is changed where the lists are; here he is only taken from her, or given back.
 */
export function FanEntrustment({
  creatorId,
  fanId,
}: {
  creatorId: string;
  fanId: string;
}): JSX.Element | null {
  const read = useEntrustment(creatorId, fanId);
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (read.data === undefined) return null;
  const { entrusted, why } = read.data;

  const set = async (excluded: boolean): Promise<void> => {
    setBusy(true);
    setFailed(false);
    const outcome = await setExcluded(creatorId, fanId, excluded);
    if (outcome.kind === 'ok')
      await Promise.all(
        // His conversation and his line say it too.
        [
          audienceKey(creatorId),
          ['conversation', creatorId],
          ['conversations', creatorId],
          ['fans'],
          ['fans-waiting'],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    else setFailed(true);
    setBusy(false);
  };

  return (
    <div className="au-row au-fan">
      <div className="au-row__words">
        <p className="au-row__name">Confié à Lyah</p>
        <p className="au-row__detail">{whyWords(read.data)}</p>
        {failed ? (
          <p className="au-notice" data-bad role="alert">
            Rien n’a changé : réessaie dans un instant.
          </p>
        ) : null}
      </div>
      {entrusted || why === 'excluded' ? (
        <button
          type="button"
          className="nv-btn nv-btn--soft"
          disabled={busy}
          onClick={() => void set(entrusted)}
        >
          {entrusted ? 'Ne plus lui confier' : 'Lui confier'}
        </button>
      ) : (
        <Link
          to="/creatrices"
          search={creatorsSearch('hours', CreatorIdSchema.parse(creatorId))}
          className="nv-btn nv-btn--soft"
        >
          Voir les listes
        </Link>
      )}
    </div>
  );
}
