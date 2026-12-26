import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { readoutNext, readoutStep, useReadoutRelease } from '../readout';
import { useFloatingTip, type TipContent } from '../tip';

import {
  QUAY_PHONE,
  QUAY_SHAPES,
  QUAY_SHORT_SCREEN,
  QUAY_SIGNS,
  QUAY_SPANS,
  quayDrawing,
  type QuayDrawing,
  type QuaySpan,
} from './geometry';
import './quay.css';

/** One step of the running total: a day, a night, an hour. */
export interface QuayStep {
  readonly key: string;
  /** How the tip names it. */
  readonly title: string;
  /** The running total at its end. */
  readonly total: number;
}

/** A period still running, and its objective in words over its ring: « Objectif 2 900 € »; null when none is ahead. */
export interface QuayPeriod extends QuaySpan {
  readonly goalWord: string | null;
}

export interface QuayProps {
  /** The curve in words, for whoever does not see it. */
  readonly label: string;
  /** The steps up to now: the curve stops at the last one. */
  readonly steps: readonly QuayStep[];
  /** The running totals of the period compared, step for step; null when there is nothing to compare. */
  readonly before: readonly number[] | null;
  readonly format: (total: number) => string;
  /** The period read, then the one compared, in the tip, and under the curve when there are two. */
  readonly names: { readonly now: string; readonly before: string };
  /** What the axis writes, evenly from its left edge to its right one; the screen's words (days, nights, hours). */
  readonly axis: readonly string[];
  /** Red for the money; violet for what Lyah sold. */
  readonly tone?: 'neon' | 'agent';
  /** On a phone: a card among the others, the head of the page from edge to edge, or that head under the page's title. */
  readonly phone?: 'card' | 'bleed' | 'slim';
  /** More lines for the step read, under its total. */
  readonly more?: (index: number) => readonly (readonly [string, string])[];
  /** The whole period, when it is still running: the curve stops at now, the objective hangs at its end. */
  readonly span?: QuayPeriod;
  /** The figure and its words, in ink, over the curve and never crossed by the curve. */
  readonly children: ReactNode;
}

/** Half of the mark that says which step is read, and a pixel. */
const MARK_ROOM = 7;

/**
 * The one lit place of a screen (Charles, 21/12, then 23/12: « juste la courbe en néon », neither houses nor water). The
 * period's running total is a neon tube on the card's own ground; the period compared is a thin dotted line; the figure
 * stands in ink above them. Nothing sold: the tube is there, grey and out. The light runs along it once, never under
 * reduced motion.
 */
export function Quay({
  label,
  steps,
  before,
  format,
  names,
  axis,
  tone = 'neon',
  phone = 'card',
  more,
  span,
  children,
}: QuayProps): JSX.Element {
  const box = useRef<HTMLElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [at, setAt] = useState<number | null>(null);
  const tip = useFloatingTip();
  const narrow = width < QUAY_PHONE;
  const short = useShortScreen();
  const shape =
    span === undefined
      ? QUAY_SHAPES[narrow ? (phone === 'slim' ? 'bleed' : phone) : 'wide']
      : QUAY_SPANS[
          narrow ? (phone === 'slim' ? (short ? 'low' : 'slim') : short ? 'short' : 'phone') : 'wide'
        ];
  const drawing = quayDrawing(
    steps.map((step) => step.total),
    before,
    width,
    shape,
    span ?? null,
  );
  const { points, lit, scene } = drawing;
  const hasBefore = drawing.before !== null;
  const reading = (index: number, step: QuayStep): TipContent => {
    const was = hasBefore ? before?.[index] : undefined;
    const rows: [string, string][] = [[names.now, format(step.total)]];
    const rowKeys: ('solid' | 'dashed')[] = ['solid'];
    if (was !== undefined) {
      rows.push([names.before, format(was)]);
      rowKeys.push('dashed');
    }
    return {
      title: step.title,
      rows: [...rows, ...(more?.(index) ?? []).map(([name, value]): [string, string] => [name, value])],
      rowKeys,
      compact: narrow,
    };
  };
  const read = (index: number | null): void => {
    const element = plot.current;
    const point = index === null ? undefined : points[index];
    const step = index === null ? undefined : steps[index];
    if (index === null || element === null || point === undefined || step === undefined) {
      setAt(null);
      tip.hide();
      return;
    }
    setAt(index);
    tip.show(reading(index, step), element, { marker: element.getBoundingClientRect().left + point.x });
  };
  const pick = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const area = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - area.left) / Math.max(1, area.width);
    if (span !== undefined) {
      const slot = Math.round(share * Math.max(1, span.slots, steps.length)) - 1;
      // Past now there is nothing to read yet.
      read(
        slot > steps.length || !Number.isFinite(slot) ? null : Math.min(steps.length - 1, Math.max(0, slot)),
      );
      return;
    }
    const index = Math.round(share * (steps.length - 1));
    read(Math.min(steps.length - 1, Math.max(0, Number.isFinite(index) ? index : 0)));
  };
  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = readoutStep(event.key, steps.length);
    if (step === null) return;
    event.preventDefault();
    read(readoutNext(at, step, steps.length));
  };
  useReadoutRelease(plot, at !== null, () => {
    read(null);
  });
  const point = at === null ? undefined : points[at];
  // One curve needs no legend: the title names it.
  const compared = span === undefined && lit && hasBefore;
  const reach = Math.max(0, scene - shape.rise - 56);
  return (
    <figure
      className="quay"
      ref={box}
      data-tone={tone}
      data-phone={phone}
      data-lit={lit}
      data-span={span === undefined ? undefined : ''}
    >
      <QuayScene key={steps[0]?.key} width={width} height={scene} drawing={drawing} />
      <div className="quay__words">{children}</div>
      <div
        className="quay__plot"
        data-readout
        ref={plot}
        role="img"
        aria-label={label}
        {...(lit
          ? {
              tabIndex: 0,
              onKeyDown: onKey,
              onBlur: () => {
                read(null);
              },
              onPointerMove: pick,
              onPointerDown: pick,
              onPointerLeave: (event: ReactPointerEvent) => {
                if (event.pointerType === 'mouse') read(null);
              },
            }
          : {})}
        style={{ top: reach, height: scene - reach }}
      />
      {drawing.goal === null || span === undefined || span.goalWord === null ? null : (
        <span className="quay__goal nv-num" aria-hidden="true" style={{ top: drawing.goal.y }}>
          {span.goalWord}
        </span>
      )}
      {point === undefined ? null : (
        <span
          className="quay__mark"
          aria-hidden="true"
          style={{
            // Whole at both edges: the first step and the last stand on the picture's sides.
            left: Math.min(width - MARK_ROOM, Math.max(MARK_ROOM, point.x)),
            top: point.y,
            height: scene - point.y,
          }}
        />
      )}
      <figcaption className="quay__foot" data-lines={compared && axis.length > 2 ? 2 : 1} aria-hidden="true">
        <span className="quay__axis">
          {axis.map((word, i) => (
            <span key={`${String(i)}-${word}`}>{word}</span>
          ))}
        </span>
        {compared ? (
          <span className="quay__keys">
            <span className="quay__key">{names.now}</span>
            <span className="quay__key quay__key--before">{names.before}</span>
          </span>
        ) : null}
      </figcaption>
      {tip.element}
    </figure>
  );
}

/** A screen too short for the whole hero above its first gesture. */
function useShortScreen(): boolean {
  const [short, setShort] = useState(() => window.innerHeight < QUAY_SHORT_SCREEN);
  useEffect(() => {
    const read = (): void => {
      setShort(window.innerHeight < QUAY_SHORT_SCREEN);
    };
    window.addEventListener('resize', read);
    return () => {
      window.removeEventListener('resize', read);
    };
  }, []);
  return short;
}

/** The width the scene is drawn for: its box's own. */
function useWidth(box: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(824);
  useEffect(() => {
    const element = box.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [box]);
  return width;
}

/**
 * A name in place of a curve: Lyah before her first night (« ok maquette », Charles 22/12). `children` stand beside it
 * on a computer, under it on a phone.
 */
export function QuaySign({ name, children }: { name: string; children: ReactNode }): JSX.Element {
  const box = useRef<HTMLElement>(null);
  const width = useWidth(box);
  const { scene, size, left } = QUAY_SIGNS[width < QUAY_PHONE ? 'phone' : 'wide'];
  return (
    <section
      className="quay quay--sign"
      ref={box}
      data-tone="agent"
      data-phone="bleed"
      data-lit="true"
      aria-label={name}
    >
      <svg className="quay__scene" width={width} height={scene} aria-hidden="true">
        <text className="quay__sign" x={left} y={(scene + size * 0.62) / 2} fontSize={size}>
          {name}
        </text>
      </svg>
      <div className="quay__beside">{children}</div>
    </section>
  );
}

/** The curve and its light, for the eye alone: the figure beside it says the same in words. */
function QuayScene({
  width,
  height,
  drawing,
}: {
  width: number;
  height: number;
  drawing: QuayDrawing;
}): JSX.Element {
  const id = useId();
  const paint = (name: string): string => `url(#${id}${name})`;
  const { line, area, before, end, goal, passed, lit } = drawing;
  const size = { width, height, viewBox: `0 0 ${String(width)} ${String(height)}` };
  // The light spreads past the line's own box, flat as it may be.
  const wide = {
    filterUnits: 'userSpaceOnUse' as const,
    x: -80,
    y: -80,
    width: width + 160,
    height: height + 160,
  };
  return (
    <div className="quay__scene" style={{ height }} aria-hidden="true">
      <svg {...size}>
        {before === null ? null : <path className="quay__before" d={before} />}
        {goal === null || end === null ? null : (
          <>
            <path
              className="quay__ahead"
              d={`M${end.x.toFixed(1)} ${end.y.toFixed(1)}L${(goal.x - 6).toFixed(1)} ${goal.y.toFixed(1)}`}
            />
            <circle className="quay__ring" cx={goal.x} cy={goal.y} r={5} />
          </>
        )}
        {lit ? null : <path className="quay__tube quay__tube--out" d={line} />}
      </svg>
      {lit ? (
        <svg {...size} className="quay__light">
          <defs>
            <filter id={`${id}far`} {...wide}>
              <feGaussianBlur stdDeviation="22" />
            </filter>
            <filter id={`${id}near`} {...wide}>
              <feGaussianBlur stdDeviation="6" />
            </filter>
            <linearGradient id={`${id}under`} x2="0" y2="1">
              <stop offset="0" className="quay__under-top" />
              <stop offset="1" className="quay__under-low" />
            </linearGradient>
            {end === null ? null : (
              <>
                <linearGradient id={`${id}fade`} gradientUnits="userSpaceOnUse" x1={end.x - 120} x2={end.x}>
                  <stop offset="0" stopColor="white" />
                  <stop offset="1" stopColor="white" stopOpacity="0" />
                </linearGradient>
                <mask id={`${id}now`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                  <rect width={width} height={height} fill={paint('fade')} />
                </mask>
              </>
            )}
          </defs>
          {area === null ? null : (
            // Under the curve the light fades to nothing at now: no wall where the period stops.
            <path
              className="quay__under"
              d={area}
              fill={paint('under')}
              {...(end === null ? {} : { mask: paint('now') })}
            />
          )}
          <path className="quay__halo quay__halo--far" d={line} filter={paint('far')} />
          <path className="quay__halo quay__halo--near" d={line} filter={paint('near')} />
          <path className="quay__tube" d={line} />
          <path className="quay__core" d={line} />
          {passed === null ? null : <circle className="quay__passed" cx={passed.x} cy={passed.y} r={6} />}
        </svg>
      ) : null}
      {end === null ? null : <span className="quay__now" style={{ left: end.x, top: end.y }} />}
    </div>
  );
}
