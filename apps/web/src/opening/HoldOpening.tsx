import { useLayoutEffect, type JSX } from 'react';

import { holdOpening } from './screen';

/** What the app shows while it has nothing to say yet: the opening screen of index.html, held in place. */
export function HoldOpening(): JSX.Element {
  useLayoutEffect(() => holdOpening(), []);
  return <main className="nv-aura min-h-dvh" aria-busy="true" aria-label="Chargement d’Impera" />;
}
