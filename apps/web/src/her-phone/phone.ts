import { useSyncExternalStore } from 'react';

/**
 * The creator's app on her phone (maquette validée par Charles le 24/12): her own screens, sheets and page changes, at
 * the width where the shell's rail becomes a bar (`shell.css`). On a computer her space keeps the CRM's layout.
 */
const PHONE = '(max-width: 820px)';

/** The mark the shell puts on the page while a creator's rail is on screen: her phone's styles hang on it. */
const APP = 'creator';

const query = (): MediaQueryList | null => (typeof matchMedia === 'function' ? matchMedia(PHONE) : null);

function subscribe(listener: () => void): () => void {
  const list = query();
  // An old Safari knows the width without telling its changes: read at each drawing, then.
  if (list === null || !('addEventListener' in list)) return () => undefined;
  list.addEventListener('change', listener);
  return () => {
    list.removeEventListener('change', listener);
  };
}

/** The same, asked once, outside React. */
export const isPhoneWidth = (): boolean => query()?.matches === true;

/** Whether this screen is a phone's width. Asked by a creator's screens only: every other role keeps its layout. */
export const usePhone = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => query()?.matches ?? false,
    () => false,
  );

/** Marks the page as hers, or takes the mark off: the windows drawn on the body read it too. */
export function markHerApp(on: boolean): void {
  if (on) document.documentElement.dataset['app'] = APP;
  else delete document.documentElement.dataset['app'];
}

/** Whether her app is on screen, on a phone: asked at the time of a gesture, outside React. */
export const isHerPhone = (): boolean =>
  document.documentElement.dataset['app'] === APP && query()?.matches === true;
