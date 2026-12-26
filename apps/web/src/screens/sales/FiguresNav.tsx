import type { JSX } from 'react';

import { SubNav } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/** Gains' two screens: what her sales leave her, and her fans. */
export function FiguresNav(): JSX.Element {
  return (
    <SubNav
      label="Gains"
      items={[
        { to: '/chiffres', label: 'Ta part' },
        { to: '/chiffres/fans', label: screenLabel('/chiffres/fans') },
      ]}
    />
  );
}
