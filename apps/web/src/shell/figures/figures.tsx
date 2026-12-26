import { chartPoints, donutArcs, linePath, ringDash } from '@impera/design-system';
import {
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type JSX,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { useFloatingTip, type FloatingTip, type TipContent } from './tip';

/*
 * The figures every screen draws the same way (Charles, 21/11): the donut, its legend's lighting, the meter, the
 * ring, the small curve and the columns. Their look and their motion are the design system's (`nv-donut`, `nv-breakdown`,
 * `nv-meter`, `nv-spark`, `nv-cols`); a screen gives numbers, colours and words, never a class of its own for the
 * drawing.
 */

/** The donut's box: 132 units wide, a tube on a circle of radius 52, as `nv-donut` draws it. */
const BOX = 132;
const RADIUS = 52;
const CIRCLE = { cx: BOX / 2, cy: BOX / 2, r: RADIUS } as const;
/** The tube's width when the screen asks for none (`--nv-donut-tube`), in the box's units. */
const TUBE = 6;
/** What the eye sees between two slices, once their round ends have eaten a tube's width. */
const AIR = 3;
/** The shortest a slice is drawn beside others, its round ends aside. */
const LEAST = 3;
/** The halo of the slice under the hand: how many times the tube's width, and how strong. */
const HALO = [
  [4.6, 0.05],
  [3.8, 0.06],
  [3.1, 0.08],
  [2.4, 0.11],
  [1.8, 0.16],
] as const;

export interface DonutSlice {
  readonly key: string;
  /** A CSS colour, a series token most often (`var(--nv-series-1)`). */
  readonly colour: string;
  /** An amount or a share: whatever adds up to the whole. */
  readonly value: number;
}

/**
 * A donut: one arc per slice, drawn in one after the other; the slice at `lit` comes out and the others step back.
 * The middle is the caller's (`nv-donut__value`, `nv-donut__sub`): the total at rest, the lit slice otherwise.
 * A donut always answers the pointer (Charles, 21/11): with `lit` and `onLit` the screen holds which slice is lit, to
 * light its legend and its middle too; without them the ring lights its own arcs. `of` is the whole when the slices
 * do not add up to it (one share alone against its track). With `tip` and `tipOf`, the slice under the mouse or the
 * finger also says itself in the one floating tip, its amount and share beside it (Charles, 11/12: « ça doit grossir,
 * avec des informations en plus »).
 */
/**
 * Where a slice's tip sits (Design 11/12): under the ring with the mouse, never on the legend beside it; over the ring
 * on a phone (`data-readout`), never under the finger.
 */
const DONUT_TIP = { around: true, still: true } as const;

export function Donut({
  label,
  slices,
  lit: held,
  onLit: hold,
  of,
  tube = TUBE,
  tip,
  tipOf,
  children,
}: {
  /** What the ring says to a screen reader: its title and each share. */
  label: string;
  slices: readonly DonutSlice[];
  lit?: number | null;
  onLit?: (index: number | null) => void;
  of?: number;
  /** The tube's width in the box's 132 units: a small donut asks for a wider one, and its gaps follow. */
  tube?: number;
  /** The screen's floating tip, and what each slice says in it. */
  tip?: FloatingTip;
  tipOf?: (index: number) => TipContent;
  children?: ReactNode;
}): JSX.Element {
  const [own, setOwn] = useState<number | null>(null);
  // The screen's tip when it has one, the ring's own otherwise.
  const ownTip = useFloatingTip();
  const said = tipOf === undefined ? undefined : (tip ?? ownTip);
  // The screen's when it holds the lit slice, the ring's own otherwise.
  const lit = held === undefined ? own : held;
  const onLit = hold ?? setOwn;
  const values = slices.map((slice) => slice.value);
  const sum = values.reduce((total, value) => total + Math.max(0, value), 0);
  const solo = of !== undefined;
  const geometry = solo
    ? donutArcs([...values, Math.max(0, of - sum)], RADIUS, 0)
    : donutArcs(values, RADIUS, tube + AIR, LEAST);
  return (
    <div
      className={`nv-donut${solo ? ' nv-donut--solo' : ''}${lit === null ? '' : ' is-lit'}`}
      style={tube === TUBE ? undefined : { '--nv-donut-tube': `${String(tube)}px` }}
      data-readout={tipOf === undefined ? undefined : ''}
      role="img"
      aria-label={label}
    >
      <svg viewBox={`0 0 ${String(BOX)} ${String(BOX)}`} aria-hidden="true">
        <circle className="nv-donut__track" {...CIRCLE} />
        {slices.map((slice, i) => {
          const arc = geometry[i];
          if (arc === undefined || slice.value <= 0) return null;
          const told = said === undefined || tipOf === undefined ? null : said.bind(tipOf(i), DONUT_TIP);
          return (
            <g
              key={slice.key}
              className={lit === i ? 'nv-donut__arc is-on' : 'nv-donut__arc'}
              style={{ '--_c': slice.colour, '--_dash': arc.dash, '--_i': i }}
              strokeDashoffset={arc.offset}
              onPointerEnter={(event) => {
                // A mouse lights on entering; a finger's touch lights, and puts out the slice it lit.
                onLit(event.pointerType !== 'mouse' && lit === i ? null : i);
              }}
              onPointerMove={(event) => {
                if (event.pointerType === 'mouse') told?.onPointerMove(event);
              }}
              onPointerDown={told?.onPointerDown}
              onPointerLeave={(event) => {
                told?.onPointerLeave(event);
                if (event.pointerType === 'mouse') onLit(null);
              }}
            >
              {lit === i
                ? HALO.map(([times, strength]) => (
                    <circle
                      key={times}
                      className="nv-donut__halo"
                      {...CIRCLE}
                      style={{ '--_k': times, '--_o': strength }}
                    />
                  ))
                : null}
              <circle className="nv-donut__tube" {...CIRCLE} />
              {lit === i ? <circle className="nv-donut__heart" {...CIRCLE} /> : null}
              <circle
                className="nv-donut__hit"
                {...CIRCLE}
                strokeDasharray={arc.hit.dash}
                strokeDashoffset={arc.hit.offset}
              />
            </g>
          );
        })}
      </svg>
      {children === undefined ? null : (
        <span className="nv-donut__middle" aria-hidden="true">
          {children}
        </span>
      )}
      {tip === undefined && tipOf !== undefined ? ownTip.element : null}
    </div>
  );
}

export interface LitRow {
  readonly onPointerEnter: (event: PointerEvent) => void;
  readonly onPointerLeave: (event: PointerEvent) => void;
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
  readonly onClick: () => void;
}

/**
 * Which slice of a donut is lit, and what a row of its legend (`nv-breakdown__row`, a button) does about it: a
 * mouse lights on entering and puts out on leaving; a finger's tap lights or puts out; the keyboard lights on focus.
 * A tap's own entering and focus would light before its click undoes it, so the pointer that pressed is remembered.
 */
export function useLit(): {
  readonly lit: number | null;
  readonly setLit: (index: number | null) => void;
  readonly row: (index: number) => LitRow;
} {
  const [lit, setLit] = useState<number | null>(null);
  const pressedBy = useRef<string | null>(null);
  return {
    lit,
    setLit,
    row: (index) => ({
      onPointerEnter: (event) => {
        if (event.pointerType === 'mouse') setLit(index);
      },
      onPointerLeave: (event) => {
        if (event.pointerType === 'mouse') setLit(null);
      },
      onPointerDown: (event) => {
        pressedBy.current = event.pointerType;
      },
      onFocus: () => {
        if (pressedBy.current === null) setLit(index);
      },
      onBlur: () => {
        pressedBy.current = null;
        setLit(null);
      },
      onClick: () => {
        const by = pressedBy.current;
        pressedBy.current = null;
        if (by === 'mouse') setLit(index);
        else setLit(lit === index ? null : index);
      },
    }),
  };
}

/**
 * A meter: how far along, from 0 to 100 %, on its track. `label` says it to a screen reader; without it the meter
 * is decoration beside a figure that already says the same. `colour` is a CSS colour, the data's ink by default.
 * `mark` is where the objective stands on the same track, in percent, or each step of it: a thin line across it, so the
 * eye reads at once whether the fill is short of it or past it.
 */
export function Meter({
  percent,
  label,
  colour,
  mark,
}: {
  percent: number;
  label?: string;
  colour?: string;
  mark?: number | readonly number[];
}): JSX.Element {
  const marks = mark === undefined ? [] : typeof mark === 'number' ? [mark] : mark;
  const within = (value: number): string => `${String(Math.min(100, Math.max(0, value)))}%`;
  const width = within(percent);
  return (
    <span
      className="nv-meter"
      role={label === undefined ? undefined : 'img'}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
    >
      <span style={colour === undefined ? { '--_w': width } : { '--_w': width, '--_c': colour }} />
      {marks.map((one) => (
        <i key={one} className="nv-meter__mark" style={{ '--_m': within(one) }} />
      ))}
    </span>
  );
}

/** The ring's box: 66 units wide, a circle of radius 28 and 7 thick, as `nv-ring` draws it. */
const RING_BOX = 66;
const RING_RADIUS = 28;

/**
 * A ring: one part of a whole, from 0 to 1, drawn clockwise from the top; what it counts sits in its middle
 * (`children`). `label` says it to a screen reader. `colour` is a CSS colour, the neon by default. At nothing, no value
 * circle at all: a round cap of length 0 would still draw a lit dot.
 */
export function Ring({
  share,
  label,
  colour,
  className,
  full,
  children,
}: {
  share: number;
  label: string;
  colour?: string;
  className?: string;
  /** The whole is reached: the screen may dress it (`data-full`). */
  full?: boolean;
  children?: ReactNode;
}): JSX.Element {
  const part = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  const half = RING_BOX / 2;
  return (
    <div
      className={className === undefined ? 'nv-ring' : `nv-ring ${className}`}
      role="img"
      aria-label={label}
      data-full={full === true ? 'true' : undefined}
      style={colour === undefined ? undefined : { '--_c': colour }}
    >
      <svg viewBox={`0 0 ${String(RING_BOX)} ${String(RING_BOX)}`} aria-hidden="true">
        <circle className="nv-ring__track" cx={half} cy={half} r={RING_RADIUS} />
        {part === 0 ? null : (
          <circle
            className="nv-ring__value"
            cx={half}
            cy={half}
            r={RING_RADIUS}
            strokeDasharray={ringDash(part, RING_RADIUS)}
          />
        )}
      </svg>
      <span className="nv-ring__label nv-num" aria-hidden="true">
        {children}
      </span>
    </div>
  );
}

export interface Step {
  readonly label: string;
  /** When it was reached, as the screen says it (« à 16 h 46 »). */
  readonly when?: string | null;
}

/**
 * Steps: where something stands on a short path (sent, seen, settled). `reached` is the index of the step it stands
 * on: every step up to it is filled and ticked, that one wears the halo, the rest stay hollow. `label` says the whole
 * to a screen reader. `colour` is a CSS colour, the data's ink by default.
 */
export function Steps({
  steps,
  reached,
  label,
  colour,
}: {
  steps: readonly Step[];
  reached: number;
  label: string;
  colour?: string;
}): JSX.Element {
  return (
    <ol className="nv-steps" aria-label={label} style={colour === undefined ? undefined : { '--_c': colour }}>
      {steps.map((step, index) => (
        <li
          key={step.label}
          className="nv-steps__step"
          data-done={index <= reached ? 'true' : undefined}
          aria-current={index === reached ? 'step' : undefined}
        >
          <span className="nv-steps__node" aria-hidden="true">
            {index <= reached ? (
              <svg viewBox="0 0 12 12">
                <path d="M2.5 6.4l2.3 2.3 4.7-5" />
              </svg>
            ) : null}
          </span>
          <span className="nv-steps__label">{step.label}</span>
          {step.when == null ? null : <span className="nv-steps__when nv-num">{step.when}</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * The small curve at a tile's foot: 1.5px, no axis, no point, a fill of 12 % at most, in the trend's colour, or in its
 * series' `colour` when the curve belongs to a series of a chart beside it.
 * Decorative: the tile's figure and its change say it, so it is hidden from assistive technologies.
 */
export function Spark({
  values,
  tone,
  colour,
}: {
  values: readonly number[];
  tone: 'up' | 'down';
  colour?: string;
}): JSX.Element {
  const fill = useId();
  const frame = { width: 200, height: 32, padTop: 3, padBottom: 2 };
  const low = Math.min(0, ...values);
  const high = Math.max(1, ...values);
  const line = chartPoints(values, frame, { min: low, max: high });
  const first = line[0];
  const last = line.at(-1);
  const area =
    first === undefined || last === undefined
      ? ''
      : `${linePath(line)} L${String(last.x)},${String(frame.height)} L${String(first.x)},${String(frame.height)} Z`;
  return (
    <svg
      className={`nv-spark nv-spark--${tone}`}
      viewBox={`0 0 ${String(frame.width)} ${String(frame.height)}`}
      preserveAspectRatio="none"
      style={colour === undefined ? undefined : { '--_c': colour }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" className="nv-spark__fill-top" />
          <stop offset="1" className="nv-spark__fill-bottom" />
        </linearGradient>
      </defs>
      <path className="nv-spark__area" d={area} fill={`url(#${fill})`} />
      <path className="nv-spark__line" d={linePath(line)} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface ColumnPart {
  readonly key: string;
  /** A CSS colour, a series token most often; the data's ink without one. */
  readonly colour?: string;
  readonly value: number;
  /** Of another nature than the plain part: forecast, covered, still under way. */
  readonly hatched?: boolean;
}

export interface Column {
  readonly key: string;
  /** Under the column; empty when this column carries no label. */
  readonly label: string;
  /** What the column says to a screen reader: its step and its figure. */
  readonly says: string;
  /** Bottom to top, in the legend's order. */
  readonly parts: readonly ColumnPart[];
  /** The step the screen reads (a chosen week): its label in bold, its figure written above it. */
  readonly chosen?: { readonly figure: string };
  /** What happened that day, a mark or two between the stack and its label (what went out, a boost). */
  readonly below?: ReactNode;
  /** What the column does under the pointer: a tip's handlers most often. */
  readonly handlers?: Pick<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'onPointerMove' | 'onPointerDown' | 'onPointerLeave' | 'onFocus' | 'onBlur'
  >;
}

export const COLUMN_STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * Columns: a series in time, one stacked column per step over a grid of ticks. The column under the pointer, the
 * finger or the keyboard swells and the others step back; one column is in the tab order, the arrows, Home and End
 * move between them. `top` is the plot's top (the last tick most often); `mark` draws a reference line (an
 * objective, an average) at its value.
 */
export function Columns({
  label,
  columns,
  top,
  ticks,
  mark,
}: {
  /** What the plot says to a screen reader: what it counts, over what, and how to move in it. */
  label: string;
  columns: readonly Column[];
  top: number;
  ticks: readonly { readonly value: number; readonly text: string }[];
  mark?: number;
}): JSX.Element {
  const [focus, setFocus] = useState(columns.length - 1);
  const current = Math.min(Math.max(0, focus), columns.length - 1);
  const bars = useRef<HTMLDivElement>(null);
  const scale = top > 0 ? top : 1;
  const share = (value: number): string => `${String((value / scale) * 100)}%`;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step =
      event.key === 'Home' ? -columns.length : event.key === 'End' ? columns.length : COLUMN_STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = Math.min(Math.max(0, current + step), columns.length - 1);
    setFocus(next);
    bars.current?.querySelectorAll<HTMLButtonElement>('.nv-col')[next]?.focus();
  };
  // A finger slid sideways reads the column under it, one day after the other: the finger keeps the column it first
  // touched (pointer capture), so the one under it is found by its position and given the focus, which opens its tip.
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'mouse' || typeof document.elementFromPoint !== 'function') return;
    const under = document.elementFromPoint(event.clientX, event.clientY)?.closest('.nv-col');
    if (!(under instanceof HTMLButtonElement) || !event.currentTarget.contains(under)) return;
    if (document.activeElement !== under) under.focus({ preventScroll: true });
  };
  // One mark is enough to give every column its line of marks: the stacks keep one floor.
  const marked = columns.some((column) => column.below !== undefined);
  return (
    <div className="nv-cols" data-readout="" data-marked={marked ? '' : undefined}>
      <div className="nv-cols__grid" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick.value} style={{ '--_y': share(tick.value) }}>
            <i>{tick.text}</i>
          </span>
        ))}
        {mark === undefined ? null : <span className="nv-cols__mark" style={{ '--_y': share(mark) }} />}
      </div>
      <div
        className="nv-cols__bars"
        style={{ '--_n': columns.length }}
        role="group"
        aria-label={label}
        ref={bars}
        onKeyDown={onKeyDown}
        onPointerMove={onPointerMove}
        onFocus={(event) => {
          const at = Number(event.target.getAttribute('data-i'));
          if (Number.isInteger(at)) setFocus(at);
        }}
      >
        {columns.map((column, i) => (
          <button
            type="button"
            key={column.key}
            className="nv-col"
            style={{ '--_i': i }}
            tabIndex={i === current ? 0 : -1}
            aria-label={column.says}
            aria-current={column.chosen === undefined ? undefined : 'true'}
            data-i={i}
            {...column.handlers}
          >
            {column.chosen === undefined ? null : (
              <span
                className="nv-col__figure"
                aria-hidden="true"
                style={{
                  '--_t': Math.min(
                    1,
                    column.parts.reduce((sum, part) => sum + Math.max(0, part.value), 0) / scale,
                  ),
                }}
              >
                {column.chosen.figure}
              </span>
            )}
            <span className="nv-col__stack">
              {column.parts.map((part) =>
                part.value <= 0 ? null : (
                  <span
                    key={part.key}
                    className={part.hatched === true ? 'nv-col__part nv-col__part--hatched' : 'nv-col__part'}
                    style={
                      part.colour === undefined
                        ? { '--_h': share(part.value) }
                        : { '--_c': part.colour, '--_h': share(part.value) }
                    }
                  />
                ),
              )}
            </span>
            {marked ? (
              <span className="nv-col__below" aria-hidden="true">
                {column.below}
              </span>
            ) : null}
            <span className="nv-col__label" aria-hidden="true">
              {column.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
