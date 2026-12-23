import type { JSX } from 'react';

import { SubNav } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';

/** Contenu's two screens: what she sends, and what she already has. */
export function ContentNav(): JSX.Element {
  return (
    <SubNav
      label="Contenu"
      items={[
        { to: '/contenu', label: 'Déposer' },
        { to: '/contenu/coffre', label: screenLabel('/contenu/coffre') },
      ]}
    />
  );
}
