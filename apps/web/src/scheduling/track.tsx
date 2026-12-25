import type { JSX } from 'react';

import { addDays, clockAt, zonedInstant } from './time';

/**
 * A day of the planning on one scale of hours, whoever reads it: the agency's grid in Équipe › Planning and the
 * team's week a chatter reads. A block is as tall as it lasts, and noon stands on the same line all week.
 */

/** What a day's column covers: from its first créneau to the next day's, or midnight to midnight at another hour. */
export interface DayWindow {
  readonly from: number;
  readonly to: number;
  /** The instants its lines and its hours stand at: its créneaux, or every six hours. */
  readonly marks: readonly number[];
}

export function windowOf(
  slots: readonly { readonly from: Date; readonly to: Date }[] | null,
  day: string,
  zone: string,
): DayWindow {
  const first = slots?.[0];
  const last = slots?.at(-1);
  if (slots === null || first === undefined || last === undefined) {
    return {
      from: zonedInstant(day, 0, zone).getTime(),
      to: zonedInstant(addDays(day, 1), 0, zone).getTime(),
      marks: [0, 6, 12, 18].map((hour) => zonedInstant(day, hour * 60, zone).getTime()),
    };
  }
  return {
    from: first.from.getTime(),
    to: last.to.getTime(),
    marks: slots.map((slot) => slot.from.getTime()),
  };
}

const percent = (at: number, window: DayWindow): number =>
  (Math.min(Math.max(at, window.from), window.to) - window.from) / ((window.to - window.from) / 100);

/** The hours of the scale, beside a creator's name: one line each créneau. */
export function Axis({ window, zone }: { window: DayWindow; zone: string }): JSX.Element {
  return (
    <span className="sc-axis" aria-hidden="true">
      {window.marks.map((at) => (
        <span key={at} className="sc-axis__hour nv-num" style={{ top: `${String(percent(at, window))}%` }}>
          {clockAt(new Date(at), zone)}
        </span>
      ))}
    </span>
  );
}

export interface Placed {
  readonly key: string;
  readonly from: number;
  readonly to: number;
  /** A place to fill: beside someone's shift, it gives them the room. */
  readonly open?: boolean;
  readonly node: JSX.Element;
}

/**
 * What overlaps sits side by side: each block takes the first lane free at its start. A lane of places to fill alone is
 * half as wide as one of shifts, whose names must read.
 */
function lanesOf(
  blocks: readonly Placed[],
): readonly { readonly block: Placed; readonly left: number; readonly width: number }[] {
  const sorted = blocks.toSorted((a, b) => a.from - b.from || b.to - a.to);
  const ends: number[] = [];
  const placed: { block: Placed; lane: number; group: number }[] = [];
  // The share of each lane, run by run.
  const shares: number[][] = [];
  let group = -1;
  for (const block of sorted) {
    // Nothing goes on at its start: a new run of blocks, as wide as the column again.
    if (ends.every((end) => end <= block.from)) {
      ends.length = 0;
      group += 1;
    }
    const free = ends.findIndex((end) => end <= block.from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = block.to;
    const run = (shares[group] ??= []);
    run[lane] = Math.max(run[lane] ?? 1, block.open === true ? 1 : 2);
    placed.push({ block, lane, group });
  }
  return placed.map(({ block, lane, group: run }) => {
    const lanes = shares[run] ?? [];
    const whole = lanes.reduce((sum, one) => sum + one, 0) / 100;
    const before = lanes.slice(0, lane).reduce((sum, one) => sum + one, 0);
    return { block, left: before / whole, width: (lanes[lane] ?? 1) / whole };
  });
}

/** A day's column: its lines, its blocks at the height of their hours, and the line of now. */
export function Track({
  window,
  blocks,
  now,
  zone,
}: {
  window: DayWindow;
  blocks: readonly Placed[];
  now: Date;
  zone: string;
}): JSX.Element {
  const at = now.getTime();
  return (
    <div className="sc-track">
      {window.marks.map((mark) => (
        <i
          key={mark}
          className="sc-track__line"
          data-hour={clockAt(new Date(mark), zone)}
          style={{ top: `${String(percent(mark, window))}%` }}
          aria-hidden="true"
        />
      ))}
      {lanesOf(blocks).map(({ block, left, width }) => (
        <div
          key={block.key}
          className="sc-track__block"
          style={{
            top: `${String(percent(block.from, window))}%`,
            height: `${String(percent(block.to, window) - percent(block.from, window))}%`,
            left: `${String(left)}%`,
            width: `${String(width)}%`,
          }}
        >
          {block.node}
        </div>
      ))}
      {at >= window.from && at < window.to ? (
        <i className="sc-track__now" style={{ top: `${String(percent(at, window))}%` }} aria-hidden="true" />
      ) : null}
    </div>
  );
}
