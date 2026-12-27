import { createContext, useContext } from 'react';

/** Set by the shell while a creator's app is on a phone: the shared pieces ask it, every other role reads `false`. */
export const HerAppContext = createContext(false);

/** Whether this is drawn in the creator's app, on her phone. */
export const useHerApp = (): boolean => useContext(HerAppContext);
