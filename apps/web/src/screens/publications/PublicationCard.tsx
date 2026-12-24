import type { Publication } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { NetworkTile } from './NetworkTile';
import { placeOf, whenOf } from './model';

import { creatorsSearch } from '@/creators/search';
import { thumbnailUrl } from '@/creators/telegram/week/api';
import { clockAt } from '@/scheduling/time';

/** Where a publication is read and corrected today: her channel's week, in her sheet (ADR 0162 § 3). */
export function reviewSearch(publication: Publication): ReturnType<typeof creatorsSearch> {
  return creatorsSearch('telegram', publication.creatorId);
}

/**
 * One publication to read, as its readers will see it (« ok maquette », 23/12): where and when it leaves, its picture,
 * its words, then « Valider » in one gesture or « Retoucher », which opens where it is written.
 */
export function PublicationCard({
  publication,
  zone,
  now,
  soon,
  alone,
  busy,
  onValidate,
}: {
  publication: Publication;
  zone: string;
  now: Date;
  /** It leaves within hours without a read: its hour in red. */
  soon: boolean;
  /** The only one to read: its button is the screen's gesture. */
  alone: boolean;
  busy: boolean;
  onValidate: () => void;
}): JSX.Element {
  const thumbnail =
    publication.thumbnail === null ? null : thumbnailUrl(publication.creatorId, publication.thumbnail);
  return (
    <li className="pb-card" data-soon={soon || undefined}>
      <p className="pb-card__where">
        <NetworkTile network={publication.network} kind={publication.kind} small />
        <span>{placeOf(publication)}</span>
        <span className="pb-card__when nv-num">{whenOf(publication.at, zone, now)}</span>
      </p>
      {thumbnail === null ? null : (
        <img className="pb-card__picture nv-blurrable" src={thumbnail} alt="" loading="lazy" />
      )}
      <p className="pb-card__text">{publication.text ?? 'Le texte s’écrit…'}</p>
      <p className="pb-card__who">
        {publication.creatorName}
        {publication.reused ? ', déjà paru' : null}
      </p>
      <div className="pb-card__acts">
        <button
          type="button"
          className={alone ? 'nv-btn nv-btn--neon' : 'nv-btn nv-btn--soft'}
          disabled={busy}
          aria-label={`Valider ${placeOf(publication)} de ${publication.creatorName}, ${clockAt(publication.at, zone)}`}
          onClick={onValidate}
        >
          Valider
        </button>
        <Link to="/creatrices" search={reviewSearch(publication)} className="nv-btn nv-btn--plain">
          Retoucher
        </Link>
      </div>
    </li>
  );
}
