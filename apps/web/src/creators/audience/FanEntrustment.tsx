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
  atFoot,
}: {
  creatorId: string;
  fanId: string;
  /** At the sheet's foot while he is not hers; else one of its parts. */
  atFoot: boolean;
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

  const says = whyWords(read.data);
  const refusal = failed ? (
    <p className="au-notice" data-bad role="alert">
      Rien n’a changé : réessaie dans un instant.
    </p>
  ) : null;
  const turns = entrusted || why === 'excluded';
  const turn = () => void set(entrusted);
  if (atFoot)
    return (
      <div className="fs-foot">
        <div className="fs-foot__words">
          <strong>Confié à Lyah</strong>
          <span className="fs-quiet">{says}</span>
          {refusal}
        </div>
        {turns ? (
          <button type="button" className="nv-btn nv-btn--soft" disabled={busy} onClick={turn}>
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
  return (
    <section className="fs-part" aria-labelledby="fs-entrust">
      <div className="fs-head">
        <h3 className="nv-h3 fs-title" id="fs-entrust">
          Confié à Lyah
        </h3>
        {turns ? (
          <button
            type="button"
            className="fs-link"
            aria-label={entrusted ? 'Ne plus le confier à Lyah' : 'Le confier à Lyah'}
            disabled={busy}
            onClick={turn}
          >
            {entrusted ? 'Retirer' : 'Confier'}
          </button>
        ) : (
          <Link
            to="/creatrices"
            search={creatorsSearch('hours', CreatorIdSchema.parse(creatorId))}
            className="fs-link"
          >
            Voir les listes
          </Link>
        )}
      </div>
      <p className="fs-quiet">{says}</p>
      {refusal}
    </section>
  );
}
