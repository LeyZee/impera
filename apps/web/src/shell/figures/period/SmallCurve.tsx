import { useId, useRef, type JSX } from 'react';

import { useSize } from './PeriodChart';
import { linePath, smallDrawing, type StepValue } from './geometry';
import './period.css';

/**
 * A card's small curve against the period compared, in grey behind it: green over it, amber under it, ink when
 * neither. It says what the
 * card's change already says, so it is hidden from assistive technologies; `at` is the step the card reads.
 */
export function SmallCurve({
  now,
  before,
  tone,
  at,
  pad,
}: {
  now: readonly StepValue[];
  before: readonly StepValue[];
  tone: 'up' | 'down' | 'flat';
  at: number | null;
  /** The card's own side margin: the curve stands under its figure. */
  pad: number;
}): JSX.Element {
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  const size = useSize(box, { width: 320, height: 72 });
  const drawing = smallDrawing(now, before, { ...size, pad });
  const first = drawing.now[0];
  const last = drawing.now.at(-1);
  const held = drawing.now.find((one) => one.index === at) ?? last;
  const line = linePath(drawing.now);
  const top = Math.min(...drawing.now.map((one) => one.y), size.height);
  return (
    <span className="small-curve" data-tone={tone} data-reading={at !== null} ref={box} aria-hidden="true">
      {first === undefined || last === undefined || held === undefined ? null : (
        <>
          <svg width={size.width} height={size.height}>
            <defs>
              <filter
                id={`${id}halo`}
                filterUnits="userSpaceOnUse"
                x={-20}
                y={-20}
                width={size.width + 40}
                height={size.height + 40}
              >
                <feGaussianBlur stdDeviation="4" />
              </filter>
              <linearGradient
                id={`${id}under`}
                gradientUnits="userSpaceOnUse"
                x1={0}
                x2={0}
                y1={top}
                y2={size.height - 4}
              >
                <stop className="small-curve__top" />
                <stop className="small-curve__low" offset="1" />
              </linearGradient>
            </defs>
            <path fill={`url(#${id}under)`} d={`${line}V${String(size.height)}H${first.x.toFixed(1)}z`} />
            <path className="small-curve__was" d={linePath(drawing.before)} />
            <path className="small-curve__halo" d={line} filter={`url(#${id}halo)`} />
            <path className="small-curve__line" d={line} />
            <line className="small-curve__hair" x1={held.x} x2={held.x} y1={4} y2={size.height - 10} />
          </svg>
          <span className="small-curve__dot" style={{ left: held.x, top: held.y }} />
        </>
      )}
    </span>
  );
}
