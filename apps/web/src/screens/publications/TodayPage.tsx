import { PUBLICATIONS_SOON_HOURS, type Publication, type PublicationsToday } from '@impera/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { NetworkTile } from './NetworkTile';
import { PublicationCard } from './PublicationCard';
import { PUBLICATIONS_KEY, usePublicationsToday, validatePublication } from './api';
import { notWiredLine, nothingToReadLine, placeOf, toReadLine, troubleOf } from './model';

import { ChannelRefused } from '@/creators/telegram/api';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { DaysSection, neverSet } from '@/screens/releases/DaysSection';
import { ReleaseSection } from '@/screens/releases/ReleaseSection';
import { ReviewSection } from '@/screens/releases/ReviewSection';
import { useReleaseDays, useReleases } from '@/screens/releases/api';
import { askOf, isCurrent } from '@/screens/releases/model';
import { Icon } from '@/shell/Icon';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

const HOUR_MS = 3_600_000;

/** The words of a gesture refused: the network's own sentence when it has one (« Son heure est passée… »). */
const refusalOf = (error: unknown): string =>
  error instanceof ChannelRefused
    ? error.message
    : 'La validation n’est pas passée. Réessaie dans un instant.';

/** One after the other: each network answers for its own; the first refusal stops the rest, which stay to read. */
async function validateAll(publications: readonly Publication[]): Promise<void> {
  for (const publication of publications) await validatePublication(publication);
}

/**
 * Diffusion › À publier (« ok maquette », 23/12): what leaves before tomorrow night without a read, each as its readers
 * will see it, validated one by one or together; what went wrong today above; what is already gone in one line.
 */
export function TodayPage(): JSX.Element {
  const releases = useReleases();
  const now = useNow();
  // Her releases first: they ask a hand in Reveal, where the networks' posts leave by themselves.
  const shown = (releases.data ?? []).filter((release) => isCurrent(release, readerZone(), now));
  const asked = shown.some((release) => askOf(release, now).kind !== 'none');
  const days = useReleaseDays();
  // Under the release it follows, or first while nobody chose her days; otherwise after what leaves today.
  const early = neverSet(days.data) || shown.length > 0;
  const herDays = <DaysSection days={days} lit={!asked} />;
  return (
    <div className="pb-today">
      <ReleaseSection releases={releases} />
      <ReviewSection />
      {early ? herDays : null}
      <NetworksToday quiet={asked || neverSet(days.data)} below={shown.length > 0} />
      {early ? null : herDays}
    </div>
  );
}

/**
 * What the networks send by themselves; `quiet` when a release above already holds the screen's one neon. `below` a
 * release, « Rien ne part d'ici demain soir » would deny what is read just above: nothing planned is then said by
 * nothing.
 */
function NetworksToday({ quiet, below }: { quiet: boolean; below: boolean }): JSX.Element {
  const query = usePublicationsToday();
  const now = useNow();
  const zone = readerZone();
  const client = useQueryClient();
  const [said, setSaid] = useState<string | null>(null);
  const validate = useMutation({
    mutationFn: validateAll,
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
  const { toReview } = view;
  const trouble = troubleOf(view, zone);
  const week = (
    <Link to="/publications/semaine" className="nv-btn nv-btn--soft">
      Voir la semaine
    </Link>
  );
  return (
    <>
      {trouble === null ? null : (
        <div className={`nv-note nv-note--${trouble.tone}`} role="status">
          <p className="nv-note__title">{trouble.text}</p>
          {trouble.reason}
        </div>
      )}
      {said === null ? null : (
        <p className="nv-note nv-note--warn" role="alert">
          {said}
        </p>
      )}
      {toReview.length === 0 ? (
        below && view.upcoming.length === 0 ? null : (
          <Empty
            plate
            className="pb-nothing"
            icon={<Icon name="calendar" size={20} />}
            title={nothingToReadLine(view)}
            action={week}
          />
        )
      ) : (
        <section className="nv-plate nv-plate--pad" aria-labelledby="pb-to-review">
          <header className="pb-head">
            <div>
              <h2 id="pb-to-review" className="nv-h2 pb-head__title">
                {toReadLine(toReview.length)}
              </h2>
              <p className="pb-head__note">Sans ta relecture, la publication part quand même à son heure.</p>
            </div>
            {toReview.length === 1 ? null : (
              <button
                type="button"
                className={`nv-btn ${quiet ? 'nv-btn--soft' : 'nv-btn--neon'}`}
                disabled={validate.isPending}
                aria-busy={validate.isPending}
                onClick={() => {
                  validate.mutate(toReview);
                }}
              >
                {toReview.length === 2 ? 'Valider les deux' : `Valider les ${String(toReview.length)}`}
              </button>
            )}
          </header>
          <ul className="pb-cards">
            {toReview.map((publication) => (
              <PublicationCard
                key={publication.id}
                publication={publication}
                zone={zone}
                now={now}
                soon={Date.parse(publication.at) < now.getTime() + PUBLICATIONS_SOON_HOURS * HOUR_MS}
                alone={toReview.length === 1 && !quiet}
                busy={validate.isPending}
                onValidate={() => {
                  validate.mutate([publication]);
                }}
              />
            ))}
          </ul>
        </section>
      )}
      <Quiet view={view} />
    </>
  );
}

/** What can stay quiet, at the foot: what left today, what is already read, the networks not wired yet. */
function Quiet({ view }: { view: PublicationsToday }): JSX.Element | null {
  const sent = view.today.filter((one) => one.state === 'sent');
  const read = view.toReview.length === 0 ? 0 : view.upcoming.length;
  const notWired = notWiredLine(view.networks);
  if (sent.length === 0 && read === 0 && notWired === null) return null;
  return (
    <div className="pb-quiet">
      {sent.length === 0 ? null : (
        <div className="pb-gone">
          <span>{'Parti aujourd’hui\u00a0:'}</span>
          <ul>
            {sent.map((one) => (
              <li key={one.id} title={`${placeOf(one)}, ${one.creatorName}`}>
                <NetworkTile network={one.network} kind={one.kind} small />
                <span className="sr-only">{`${placeOf(one)} de ${one.creatorName}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {read === 0 ? null : (
        <p>
          {read === 1
            ? '1 autre part seule, déjà relue.'
            : `${String(read)} autres partent seules, déjà relues.`}
        </p>
      )}
      {notWired === null ? null : <p>{notWired}</p>}
    </div>
  );
}
