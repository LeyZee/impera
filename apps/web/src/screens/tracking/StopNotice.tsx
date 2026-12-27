import type { CreatorSummary } from '@impera/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { sendingStopQuery } from './api';

import { creatorsOverviewQuery } from '@/creators/overview/api';
import { Panel } from '@/shell/layout';

type Followed = Pick<CreatorSummary, 'id' | 'displayName'>;

export interface Stops {
  /** The creators whose messages are held. */
  readonly stopped: readonly Followed[];
  readonly isStopped: (creatorId: string) => boolean;
  /** Whether the list mixes several creators: the stop then names whose it is. */
  readonly several: boolean;
  /** The general stop, or only her AI cut (PRO1-12): unread, the stop is said as the general one. */
  readonly general: boolean;
  /** One of them could not be read. */
  readonly unread: boolean;
}

/** The emergency stop of each creator a list follows, read again on its own (recette CHAT-07). */
export function useStops(creators: readonly Followed[]): Stops {
  const stops = useQueries({ queries: creators.map((creator) => sendingStopQuery(creator.id)) });
  const stopped = creators.filter((_, i) => stops[i]?.data === true);
  const overview = useQuery({ ...creatorsOverviewQuery, enabled: stopped.length > 0 });
  return {
    stopped,
    isStopped: (creatorId) => stopped.some((creator) => creator.id === creatorId),
    several: creators.length > 1,
    general: overview.data === undefined || overview.data.some((card) => card.globalStop),
    unread: stops.some((stop) => stop.isError),
  };
}

/** The stop above a list, before any decision; an unread one is never silent (relecture #597). */
export function StopNotice({ stops, liftsStop }: { stops: Stops; liftsStop: boolean }): JSX.Element | null {
  const names = stops.stopped.map((creator) => creator.displayName);
  if (names.length > 0)
    return (
      <StopBanner
        general={stops.general}
        stoppedNames={names}
        names={stops.several ? names : []}
        liftsStop={liftsStop}
        creatorId={names.length === 1 ? stops.stopped[0]?.id : undefined}
      />
    );
  if (!stops.unread) return null;
  // « Valider » may be refused without the screen having said why.
  return (
    <Panel className="tr-stop">
      <p className="tr-stop__in" role="status">
        <span className="nv-orb nv-tone--warn" aria-hidden="true" />
        <span>
          L’arrêt d’urgence n’a pas pu être lu.{' '}
          {'Si un envoi est refusé, c’est peut-être lui\u00a0: réessaie dans un instant.'}
        </span>
      </p>
    </Panel>
  );
}

/**
 * The emergency stop, said before a decision (recette CHAT-07): in amber, like every warning, with what this reader can
 * do about it. `names` lists the creators it holds when Suivi shows several; empty for one creator, or all of them.
 */
function StopBanner({
  general,
  stoppedNames,
  names,
  liftsStop,
  creatorId,
}: {
  /** The agency's general stop; otherwise only her AI is cut, and it is said so, never « arrêt d'urgence » (PRO1-12). */
  general: boolean;
  /** Every creator stopped, for a cut that is hers alone. */
  stoppedNames: readonly string[];
  names: readonly string[];
  liftsStop: boolean;
  /** The one creator stopped: the link opens her page, where her stop is lifted. */
  creatorId: string | undefined;
}): JSX.Element {
  const whom = names.length === 0 ? '' : ` pour ${names.join(', ')}`;
  // Only what is stopped: another creator followed here keeps sending (recette CHAT-07, v2).
  const whose = names.length > 1 ? 'Leurs envois' : names.length === 1 ? 'Ses envois' : 'Les envois';
  return (
    <Panel className="tr-stop">
      <p className="tr-stop__in" role="status">
        <span className="nv-orb nv-tone--warn" aria-hidden="true" />
        <span>
          <strong>
            {general
              ? `L’arrêt d’urgence est actif${whom}.`
              : `Lyah est coupée pour ${stoppedNames.join(', ')}.`}
          </strong>{' '}
          {liftsStop ? (
            <>
              {general || creatorId === undefined ? (
                <>
                  Rien ne part tant qu’{general ? 'il n’est pas levé' : 'elle n’est pas rallumée'} sur le{' '}
                  <Link to="/" className="tr-stop__link">
                    Dashboard
                  </Link>
                </>
              ) : (
                <>
                  Rien ne part tant qu’elle n’est pas rallumée depuis{' '}
                  <Link to="/" search={{ creatrice: creatorId }} className="tr-stop__link">
                    sa page
                  </Link>
                </>
              )}
              .
            </>
          ) : (
            `${whose} sont en pause\u00a0: préviens ton responsable si ça dure.`
          )}
        </span>
      </p>
    </Panel>
  );
}
