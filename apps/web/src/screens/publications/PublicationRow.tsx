import type { Publication } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { NetworkTile } from './NetworkTile';
import { placeOf } from './model';

import { creatorsSearch } from '@/creators/search';
import { thumbnailUrl } from '@/creators/telegram/week/api';
import { clockAt } from '@/scheduling/time';

/** Where a publication is read and corrected today: her channel's week, in her sheet (ADR 0162 § 3). */
export function reviewSearch(publication: Publication): ReturnType<typeof creatorsSearch> {
  return creatorsSearch('telegram', publication.creatorId);
}

/** What the line says of where it stands, after its place. */
function stateWords(publication: Publication): string {
  switch (publication.state) {
    case 'to_review':
      return 'Pas encore relu, part seul';
    case 'reviewed':
      return publication.reviewedBy === null ? 'Relu' : `Relu par ${publication.reviewedBy}`;
    case 'sent':
      return 'Parti';
    case 'removed':
      return 'Retiré';
    case 'skipped':
      return publication.reason ?? 'Rien n’est parti';
    case 'failed':
      return publication.reason ?? 'N’a pas pu partir';
  }
}

/**
 * One line of À faire (maquette Publications, 03/12): the network's tile, its picture or « Aa », its first words and
 * who and where, its hour, and « Valider » in one gesture. The words open where it is read in full.
 */
export function PublicationRow({
  publication,
  zone,
  urgent,
  busy,
  onValidate,
}: {
  publication: Publication;
  zone: string;
  /** It leaves soon without a read: its hour in red. */
  urgent: boolean;
  busy: boolean;
  /** Null: no « Valider » on this line (already read, or gone). */
  onValidate: (() => void) | null;
}): JSX.Element {
  const thumbnail =
    publication.thumbnail === null ? null : thumbnailUrl(publication.creatorId, publication.thumbnail);
  return (
    <div className="pb-row" data-urgent={urgent || undefined} data-state={publication.state}>
      <NetworkTile network={publication.network} kind={publication.kind} />
      {thumbnail === null ? (
        <span className="pb-thumb pb-thumb--text" aria-hidden="true">
          Aa
        </span>
      ) : (
        <img className="pb-thumb" src={thumbnail} alt="" loading="lazy" />
      )}
      <Link to="/creatrices" search={reviewSearch(publication)} className="pb-row__what">
        <span className="pb-row__text">{publication.text ?? 'Le texte s’écrit…'}</span>
        <span className="pb-row__sub">
          <span className="pb-row__hour nv-num">
            {clockAt(publication.at, zone)}
            <span aria-hidden="true"> · </span>
          </span>
          <b>{publication.creatorName}</b>
          <span aria-hidden="true"> · </span>
          <span>{placeOf(publication)}</span>
          {publication.reused ? <span className="pb-row__reused"> · ↺ repris</span> : null}
        </span>
        <span className="pb-row__state">{stateWords(publication)}</span>
      </Link>
      <span className="pb-row__when nv-num">{clockAt(publication.at, zone)}</span>
      {onValidate === null ? (
        <span className="pb-row__done" aria-hidden="true" />
      ) : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm pb-ok"
          disabled={busy}
          aria-label={`Valider ${placeOf(publication)} de ${publication.creatorName}, ${clockAt(publication.at, zone)}`}
          onClick={onValidate}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.5l4.5 4.5L19 7" />
          </svg>
          <span className="pb-ok__label">Valider</span>
        </button>
      )}
    </div>
  );
}
