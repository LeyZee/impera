import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';

/** What she said for the team only: read before a word of it is used. */
export const KeepIt = (): JSX.Element => (
  <p className="ah-keep">
    <Icon name="locked" />
    Pour l’équipe, ne le dis pas au fan
  </p>
);
