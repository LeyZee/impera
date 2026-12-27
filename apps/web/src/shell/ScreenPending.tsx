import type { JSX } from 'react';

import { Page } from './layout';
import { Skeleton, SkeletonCard } from './states';

/** A page on its way: its title's bar and two cards, where the real page begins. */
export function ScreenPending(): JSX.Element {
  return (
    <Page>
      <Skeleton label="Chargement de la page">
        <i className="nv-skeleton__bar nv-skeleton__bar--title" />
        <SkeletonCard lines={3} />
        <SkeletonCard lines={5} />
      </Skeleton>
    </Page>
  );
}
