import { CreatorIdSchema } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { creatorsSearch } from '../search';

import { audienceKey, entrustmentKey, setExcluded, useEntrustment } from './api';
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
    if (outcome.kind === 'ok') {
      client.setQueryData(entrustmentKey(creatorId, fanId), outcome.view);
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
    } else setFailed(true);
    setBusy(false);
  };

  const title = entrusted
    ? 'Confié à Lyah'
    : why === 'excluded'
      ? 'Lyah ne répond pas à ce fan'
      : 'Aux chatteurs';
  const says =
    why === 'excluded'
      ? 'Il figure dans « Jamais avec eux ». Si tu lèves l’exclusion, ses listes et la limite du groupe détermineront qui lui répond.'
      : whyWords(read.data);
  const refusal = failed ? (
    <p className="au-notice" data-bad role="alert">
      Rien n’a changé : réessaie dans un instant.
    </p>
  ) : null;
  const turns = entrusted || why === 'excluded';
  const turn = () => void set(entrusted);
  if (atFoot)
    return (
      <div className="fs-foot au-assignment au-assignment--foot" aria-live="polite">
        <div className="fs-foot__words au-assignment__words">
          <strong>{title}</strong>
          <span className="fs-quiet">{says}</span>
          {refusal}
        </div>
        {turns ? (
          <button type="button" className="nv-btn nv-btn--soft" disabled={busy} onClick={turn}>
            {entrusted ? 'Ne plus lui confier' : 'Lever l’exclusion'}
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
    <section className="fs-part au-assignment" aria-live="polite" aria-labelledby="fs-entrust">
      <div className="fs-head au-assignment__head">
        <h3 className="nv-h3 fs-title" id="fs-entrust">
          {title}
        </h3>
        {turns ? (
          <button
            type="button"
            className="fs-link"
            aria-label={entrusted ? 'Ne plus le confier à Lyah' : 'Lever l’exclusion'}
            disabled={busy}
            onClick={turn}
          >
            {entrusted ? 'Retirer' : 'Lever l’exclusion'}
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
