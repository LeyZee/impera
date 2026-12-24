import { useEffect, type RefObject } from 'react';

/**
 * The light that follows the hand on a card (« ok maquette », Charles 23/12): the card under the mouse is told where the
 * mouse is (`--hand-x`, `--hand-y`), its sheet draws a breath of neutral light there. One listener for a whole page,
 * and nothing for a finger, which has no hover.
 */
export function useHandLight(page: RefObject<HTMLElement | null>, cards: string): void {
  useEffect(() => {
    const element = page.current;
    if (element === null) return undefined;
    const follow = (event: PointerEvent): void => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const card = event.target.closest<HTMLElement>(cards);
      if (card === null) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--hand-x', `${String(Math.round(event.clientX - box.left))}px`);
      card.style.setProperty('--hand-y', `${String(Math.round(event.clientY - box.top))}px`);
    };
    element.addEventListener('pointermove', follow, { passive: true });
    return () => {
      element.removeEventListener('pointermove', follow);
    };
  }, [page, cards]);
}
