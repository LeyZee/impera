import { useEffect, type RefObject } from 'react';

/*
 * The one way every chart is read (« ok maquette graphiques », Charles 11/12): the mouse reads what it passes over and
 * lets go when it leaves; a finger reads what it touches or slides to, and the reading stays once it lifts, until a
 * touch outside the chart; the keyboard moves with the arrows, Home and End, and Escape lets go. A chart reads at
 * rest nothing, and dims nothing.
 */

/**
 * How far a key moves the reading among `count` steps: one step for the arrows, to the first or the last for Home and
 * End; `null` for any other key, which the chart leaves to the page.
 */
export function readoutStep(key: string, count: number): number | null {
  if (key === 'ArrowRight') return 1;
  if (key === 'ArrowLeft') return -1;
  if (key === 'Home') return -count;
  if (key === 'End') return count;
  return null;
}

/** The step the reading moves to from `current` (the last one when nothing is read yet), kept inside the chart. */
export function readoutNext(current: number | null, step: number, count: number): number {
  const from = current ?? count - 1;
  return Math.min(count - 1, Math.max(0, from + step));
}

/**
 * Lets go of a reading at a touch or a click outside the chart, or at Escape: a finger's reading stays once it lifts,
 * so something must close it.
 */
export function useReadoutRelease(
  chart: RefObject<HTMLElement | null>,
  reading: boolean,
  release: () => void,
): void {
  useEffect(() => {
    if (!reading) return undefined;
    const onDown = (event: PointerEvent): void => {
      const element = chart.current;
      if (element !== null && event.target instanceof Node && element.contains(event.target)) return;
      release();
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') release();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [chart, reading, release]);
}
