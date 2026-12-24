import { createContext, useContext } from 'react';

/*
 * One neon per screen (docs/design/nuit-pro.md): while the head of the page already holds it (« Donner un script »),
 * the buttons that save the settings under it step back.
 */

export const NeonTaken = createContext(false);

/** The class of a button that saves: neon, or soft while the page's head calls. */
export const useSaveTone = (): string => (useContext(NeonTaken) ? 'nv-btn--soft' : 'nv-btn--neon');
