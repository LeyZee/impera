import { useSyncExternalStore } from 'react';

/**
 * Whether Lyah shows her face in the bar (Charles, 04/12/2026): a choice of this browser, as Nuit and Jour are, off
 * until it is turned on in Moi › Préférences. Anything stored but `on` keeps the plain dot.
 */
export const LYAH_MASCOT_KEY = 'impera.lyah-mascot';

export const parseLyahMascot = (stored: string | null): boolean => stored === 'on';

/** Storage can throw (private window, blocked site data): the choice then lasts the visit. */
function readStored(): string | null {
  try {
    return window.localStorage.getItem(LYAH_MASCOT_KEY);
  } catch {
    return null;
  }
}

let shown: boolean | null = null;
const listeners = new Set<() => void>();

function current(): boolean {
  shown ??= parseLyahMascot(readStored());
  return shown;
}

export function setLyahMascot(on: boolean): void {
  shown = on;
  try {
    window.localStorage.setItem(LYAH_MASCOT_KEY, on ? 'on' : 'off');
  } catch {
    // Not remembered, still shown.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab of this browser chose: this one follows.
  const onStorage = (event: StorageEvent): void => {
    if (event.key !== LYAH_MASCOT_KEY) return;
    shown = parseLyahMascot(event.newValue);
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The choice, kept in step between the bar and Préférences. */
export function useLyahMascot(): boolean {
  return useSyncExternalStore(subscribe, current);
}
