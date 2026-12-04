import { PUBLICATIONS_SOON_HOURS, type Publication, type PublicationsToday } from '@impera/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { NetworkTile } from './NetworkTile';
import { PublicationRow, reviewSearch } from './PublicationRow';
import { PUBLICATIONS_KEY, usePublicationsToday, validatePublication } from './api';
import { grouped, notWiredLine, placeOf, verdictWords } from './model';

import { ChannelRefused } from '@/creators/telegram/api';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Chevron } from '@/screens/dashboard/parts';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

const HOUR_MS = 3_600_000;

/** The words of a gesture refused: the network's own sentence when it has one (« Son heure est passée… »). */
const refusalOf = (error: unknown): string =>
  error instanceof ChannelRefused
    ? error.message
    : 'La validation n’est pas passée. Réessaie dans un instant.';

/**
 * Publications › À faire (maquette validée le 03/12, ADR 0181): the verdict in one sentence with its gesture, what
 * waits for a read by hour of departure, then what can stay quiet (what left today, the networks not wired yet).
 */
export function TodayPage(): JSX.Element {
  const query = usePublicationsToday();
  const now = useNow();
  const zone = readerZone();
  const client = useQueryClient();
  const [said, setSaid] = useState<string | null>(null);
  const validate = useMutation({
    mutationFn: validatePublication,
    onSuccess: () => {
      setSaid(null);
    },
    onError: (error) => {
      setSaid(refusalOf(error));
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: [PUBLICATIONS_KEY] }),
        client.invalidateQueries({ queryKey: ['telegram-channel-week'] }),
      ]);
    },
  });

  if (query.isPending) {
    return (
      <Skeleton>
        <SkeletonCard lines={2} />
        <SkeletonCard lines={5} />
      </Skeleton>
    );
  }
  if (query.isError) {
    return (
      <Failure
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  const view = query.data;
  const focus = view.toReview.find((one) => one.id === view.verdict.focusId) ?? null;
  const busyId = validate.isPending ? validate.variables.id : null;
  return (
    <div className="pb-today">
      <Verdict view={view} zone={zone} focus={focus} busy={busyId !== null} onValidate={validate.mutate} />
      {said === null ? null : (
        <p className="nv-note nv-note--warn" role="alert">
          {said}
        </p>
      )}
      <section className="nv-plate pb-panel" aria-labelledby="pb-to-review">
        <header className="pb-panel__head">
          <h2 id="pb-to-review" className="nv-h2">
            À valider
          </h2>
          {view.toReview.length === 0 ? null : <p>le plus proche du départ en haut</p>}
        </header>
        {view.toReview.length === 0 ? (
          <Empty title="Rien à valider.">Une publication arrive ici dès qu’Impera la prépare.</Empty>
        ) : (
          grouped(view.toReview, zone, now).map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <p className="pb-group">{group.label}</p>
              {group.publications.map((publication) => (
                <PublicationRow
                  key={publication.id}
                  publication={publication}
                  zone={zone}
                  urgent={Date.parse(publication.at) < now.getTime() + PUBLICATIONS_SOON_HOURS * HOUR_MS}
                  busy={busyId === publication.id}
                  onValidate={() => {
                    validate.mutate(publication);
                  }}
                />
              ))}
            </div>
          ))
        )}
        <Link to="/publications/semaine" className="pb-more">
          <span>
            Voir la semaine
            {view.upcoming.length === 0 ? null : (
              <b>
                {' · '}
                {view.upcoming.length === 1
                  ? '1 autre déjà relue'
                  : `${String(view.upcoming.length)} autres déjà relues`}
              </b>
            )}
          </span>
          <Chevron className="pb-chev" />
        </Link>
      </section>
      <Quiet view={view} />
    </div>
  );
}

function Verdict({
  view,
  zone,
  focus,
  busy,
  onValidate,
}: {
  view: PublicationsToday;
  zone: string;
  focus: Publication | null;
  busy: boolean;
  onValidate: (publication: Publication) => void;
}): JSX.Element {
  const words = verdictWords(view, zone);
  const urgentUnread = view.verdict.reason === 'leaves_soon_unread' && focus !== null;
  return (
    <div className="pb-verdict" data-tone={words.tone}>
      <p className="pb-verdict__text" role="status">
        <span className={`nv-orb nv-tone--${words.tone}`} aria-hidden="true" />
        {words.text}
      </p>
      {words.sub === null || words.sub === '' ? null : <p className="pb-verdict__sub">{words.sub}</p>}
      {urgentUnread ? (
        <div className="pb-verdict__acts">
          <Link to="/creatrices" search={reviewSearch(focus)} className="nv-btn nv-btn--neon">
            Relire et valider
          </Link>
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            disabled={busy}
            onClick={() => {
              onValidate(focus);
            }}
          >
            Valider tel quel
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** What can stay quiet, at the foot: what left today as tiles, the networks not wired yet in one line. */
function Quiet({ view }: { view: PublicationsToday }): JSX.Element | null {
  const sent = view.today.filter((one) => one.state === 'sent');
  const notWired = notWiredLine(view.networks);
  if (sent.length === 0 && notWired === null) return null;
  return (
    <section className="nv-plate nv-plate--pad pb-quiet" aria-label="Le reste">
      {sent.length === 0 ? null : (
        <div className="pb-gone">
          <span>Parti aujourd’hui :</span>
          <ul>
            {sent.map((one) => (
              <li key={one.id} title={`${placeOf(one)} · ${one.creatorName}`}>
                <NetworkTile network={one.network} kind={one.kind} small />
                <span className="sr-only">{`${placeOf(one)} de ${one.creatorName}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {notWired === null ? null : <p className="pb-quiet__line">{notWired}</p>}
    </section>
  );
}
