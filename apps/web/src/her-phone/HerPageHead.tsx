import { useRouterState } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { herParentOf, herTitleOf } from './pages';
import { HerBackHead } from './parts';

/**
 * What a screen's shared header becomes on her phone (maquette du 24/12): the way back, the page's name, and under them
 * only what the screen needs to say or offer. Its section's tabs stay behind: her bar and Moi lead everywhere.
 */
export function HerPageHead({
  title,
  lead,
  actions,
  controls,
  onBack,
}: {
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  controls?: ReactNode;
  onBack?: (() => void) | undefined;
}): JSX.Element {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return (
    <div className="hp-top">
      <HerBackHead title={herTitleOf(path) ?? title} to={herParentOf(path)} onBack={onBack} />
      {lead === undefined || lead === null ? null : <p className="hp-quiet">{lead}</p>}
      {controls}
      {actions === undefined || actions === null ? null : <div className="hp-top__acts">{actions}</div>}
    </div>
  );
}
