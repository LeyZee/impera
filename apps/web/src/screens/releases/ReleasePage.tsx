import type { Release, ReleaseId } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { DaysLine } from './DaysSection';
import { ReleaseCard } from './ReleaseCard';
import { ReviewOfCreator } from './ReviewSection';
import { useReleases } from './api';

import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** Where a release is entered from: Diffusion for the owner, the Dashboard's « À toi » for a manager. */
export type ReleaseHome = '/publications/a-faire' | '/';

export function BackHome({ home }: { home: ReleaseHome }): JSX.Element {
  return (
    <Link to={home} className="nv-btn nv-btn--plain nv-btn--sm">
      <Icon name="back" />
      {home === '/' ? 'Dashboard' : 'Diffusion'}
    </Link>
  );
}

/** One release read by its address, or why it is not there. */
export function OneRelease({
  releaseId,
  home,
  children,
}: {
  releaseId: ReleaseId;
  home: ReleaseHome;
  children: (release: Release) => ReactNode;
}): JSX.Element {
  const releases = useReleases();
  const release = releases.data?.find((one) => one.id === releaseId);
  if (release !== undefined) return <>{children(release)}</>;
  if (releases.isPending)
    return (
      <Skeleton>
        <SkeletonCard lines={6} />
      </Skeleton>
    );
  if (releases.isError)
    return (
      <Failure
        onRetry={() => {
          void releases.refetch();
        }}
      />
    );
  return (
    <Empty
      plate
      icon={<Icon name="calendar" size={20} />}
      title="Cette sortie n’est plus là."
      action={
        <Link to={home} className="nv-btn nv-btn--soft">
          {home === '/' ? 'Revenir au Dashboard' : 'Revenir à Diffusion'}
        </Link>
      }
    />
  );
}

/** A release on its own page, reached from « À toi »: a manager has no Diffusion. */
export function ReleasePage({ releaseId, home }: { releaseId: ReleaseId; home: ReleaseHome }): JSX.Element {
  const now = useNow();
  return (
    <Page>
      <PageHeader eyebrow={<BackHome home={home} />} title="Sortie" />
      <OneRelease releaseId={releaseId} home={home}>
        {(release) => (
          <div className="rl-page">
            <ReleaseCard release={release} zone={readerZone()} now={now} />
            <ReviewOfCreator creatorId={release.creatorId} />
            <DaysLine creatorId={release.creatorId} />
          </div>
        )}
      </OneRelease>
    </Page>
  );
}
