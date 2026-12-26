import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

import { isHerPhone } from './phone';

/** How far down a sheet is pulled before it goes; a quick flick goes sooner. */
const FAR_PX = 90;
const FLICK_PX_PER_MS = 0.6;

/** Whether the pull closes the sheet, once her finger leaves it. */
export const letsGo = (pulled: number, ms: number): boolean =>
  pulled > FAR_PX || (pulled > 24 && pulled / Math.max(1, ms) > FLICK_PX_PER_MS);

interface Handlers {
  readonly onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
}

/**
 * On her phone a window is a sheet she pulls down to close, by its head. Everywhere else the handlers do nothing: a
 * window is closed by its ×, Échap or a tap outside, which all work here too.
 */
export function useSheetDrag(sheet: RefObject<HTMLElement | null>, onClose: () => void): Handlers {
  const from = useRef<{ readonly y: number; readonly at: number } | null>(null);
  const place = (pulled: number | null): void => {
    const element = sheet.current;
    if (element === null) return;
    if (pulled === null) {
      element.style.removeProperty('translate');
      delete element.dataset['pulled'];
    } else {
      element.style.setProperty('translate', `0 ${String(pulled)}px`);
      element.dataset['pulled'] = '';
    }
  };
  const pulledBy = (event: ReactPointerEvent<HTMLElement>): number =>
    from.current === null ? 0 : Math.max(0, event.clientY - from.current.y);
  return {
    onPointerDown: (event) => {
      const { target } = event;
      if (!isHerPhone() || (target instanceof Element && target.closest('button, a') !== null)) return;
      from.current = { y: event.clientY, at: event.timeStamp };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event) => {
      if (from.current !== null) place(pulledBy(event));
    },
    onPointerUp: (event) => {
      if (from.current === null) return;
      const pulled = pulledBy(event);
      const gone = letsGo(pulled, event.timeStamp - from.current.at);
      from.current = null;
      if (gone) onClose();
      place(null);
    },
    onPointerCancel: () => {
      from.current = null;
      place(null);
    },
  };
}
