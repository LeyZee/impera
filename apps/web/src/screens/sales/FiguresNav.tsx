import type { JSX } from 'react';

import { SubNav } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/** Chiffres' two screens: what her sales leave her, and her fans. */
export function FiguresNav(): JSX.Element {
  return (
    <SubNav
      label="Chiffres"
      items={[
        { to: '/chiffres', label: 'Gains' },
        { to: '/chiffres/fans', label: screenLabel('/chiffres/fans') },
      ]}
    />
  );
}
