import { useRef, useState, type JSX, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

import { Icon } from '@/shell/Icon';

/** How far a line is pushed before it counts as done, and what tells a push from a scroll. */
const FAR_PX = 88;
const START_PX = 10;

/** Whether the push ticks the line, once her finger leaves it. */
export const pushedFar = (pushed: number): boolean => pushed > FAR_PX;

/**
 * A line she pushes to the right: done (maquette du 24/12). Its button does the same for whoever does not push; a line
 * already done, or that her drop ticks, does not move.
 */
export function SwipeLine({ onDone, children }: { onDone: () => void; children: ReactNode }): JSX.Element {
  const from = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const pushed = useRef(0);
  const [moved, setMoved] = useState(0);
  const place = (next: number): void => {
    pushed.current = next;
    setMoved(next);
  };
  const end = (event: ReactPointerEvent<HTMLElement>, done: boolean): void => {
    from.current = null;
    const far = pushedFar(pushed.current);
    // The finger that pushed the line never opens it as well.
    if (pushed.current > 0) {
      const { currentTarget } = event;
      const swallow = (click: Event): void => {
        click.preventDefault();
        click.stopPropagation();
      };
      currentTarget.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => {
        currentTarget.removeEventListener('click', swallow, { capture: true });
      }, 60);
    }
    place(0);
    if (done && far) onDone();
  };
  return (
    <div className="hp-swipe" data-moved={moved > 0 || undefined} data-far={pushedFar(moved) || undefined}>
      <span className="hp-swipe__under" aria-hidden="true">
        <Icon name="done" size={20} />
        Fait
      </span>
      <div
        className="hp-swipe__line"
        style={moved > 0 ? { transform: `translateX(${String(moved)}px)` } : undefined}
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          from.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          if (from.current === null) return;
          const x = event.clientX - from.current.x;
          if (pushed.current === 0) {
            if (x < START_PX || Math.abs(event.clientY - from.current.y) > x) return;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          place(Math.max(1, x));
        }}
        onPointerUp={(event) => {
          end(event, true);
        }}
        onPointerCancel={(event) => {
          end(event, false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
