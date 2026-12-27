import type { JSX } from 'react';

import { ReleaseCard } from './ReleaseCard';
import type { useReleases } from './api';
import { isCurrent } from './model';

import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Failure } from '@/shell/states';

/** Diffusion › À publier: the releases above what the networks send by themselves, the most pressing first. */
export function ReleaseSection({
  releases,
}: {
  releases: ReturnType<typeof useReleases>;
}): JSX.Element | null {
  const now = useNow();
  const zone = readerZone();
  if (releases.isError)
    return (
      <Failure
        title="Les sorties ne se lisent pas"
        onRetry={() => {
          void releases.refetch();
        }}
      />
    );
  return (
    <>
      {(releases.data ?? [])
        .filter((release) => isCurrent(release, zone, now))
        .map((release, index) => (
          <ReleaseCard key={release.id} release={release} zone={zone} now={now} lit={index === 0} />
        ))}
    </>
  );
}
