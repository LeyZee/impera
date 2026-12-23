import { useEffect, useState } from 'react';

/** Wide enough for a list and what it opens side by side, as the stylesheets cut it. */
const BESIDE = '(min-width: 900px)';

/**
 * Whether what a list opens is read beside it: its first line is then open already, never an empty pane. `wide`
 * is the screen's own cut where its rows need more room.
 */
export function useBesideList(wide = BESIDE): boolean {
  const [beside, setBeside] = useState(() => typeof matchMedia === 'function' && matchMedia(wide).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const media = matchMedia(wide);
    const read = (): void => {
      setBeside(media.matches);
    };
    media.addEventListener('change', read);
    return () => {
      media.removeEventListener('change', read);
    };
  }, [wide]);
  return beside;
}
