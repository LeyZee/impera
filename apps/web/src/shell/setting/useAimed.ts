import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';

const GESTURES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Whoever follows a link to `#anchor` finds that card on screen, though it is drawn once read (`isShown`) and the
 * cards above it grow after it. It follows them until the first gesture, never against the reader.
 */
export function useAimed(anchor: string, isShown: boolean): void {
  const isAimed = useLocation({ select: (location) => location.hash }) === anchor;
  useEffect(() => {
    const card = document.getElementById(anchor);
    const page = card?.parentElement;
    if (!isAimed || !isShown || !page) return;
    const show = (): void => {
      card.scrollIntoView({ block: 'center' });
    };
    const growth = new ResizeObserver(show);
    const stop = (): void => {
      growth.disconnect();
      for (const gesture of GESTURES) window.removeEventListener(gesture, stop);
    };
    show();
    growth.observe(page);
    for (const gesture of GESTURES) window.addEventListener(gesture, stop, { passive: true });
    return stop;
  }, [anchor, isAimed, isShown]);
}
