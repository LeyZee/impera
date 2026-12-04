import type { JSX, ReactNode } from 'react';

import { Icon } from './Icon';
import type { IconName } from './icons';

/**
 * The one empty state (Nuit pro, ADR 0179): an icon of the dictionary, one sentence, the action that fills it.
 * No giant drawing, no centred serif.
 */
export function Empty({
  icon,
  children,
  action,
}: {
  icon: IconName;
  /** The sentence: what is missing, said plainly. */
  children: ReactNode;
  /** The gesture that fills it, if the reader may make it. */
  action?: ReactNode;
}): JSX.Element {
  return (
    <div className="nv-empty-state">
      <Icon name={icon} size={20} className="nv-empty-state__icon" />
      <p className="nv-empty-state__text">{children}</p>
      {action}
    </div>
  );
}
