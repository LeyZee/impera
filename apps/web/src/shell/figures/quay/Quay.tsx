import {
  memo,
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
  QUAY_FOOT,
  QUAY_PHONE,
  QUAY_SHAPES,
  QUAY_SIGNS,
  quayDrawing,
  quayStreaks,
  stretched,
  type QuayDrawing,
  type QuayShape,
  type QuaySignShape,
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

export interface QuayProps {
  /** The curve in words, for whoever does not see it. */
  readonly label: string;
  /** The steps up to now: the curve stops at the last one. */
  readonly steps: readonly QuayStep[];
  /** The running totals of the period compared, step for step; null when there is nothing to compare. */
  readonly before: readonly number[] | null;
  readonly format: (total: number) => string;
  /** The period read, then the one compared, under the water and in the tip. */
  readonly names: { readonly now: string; readonly before: string };
  /** What the axis writes, from its left edge to its right one; the screen's words (days, nights, hours). */
  readonly axis: readonly string[];
  /** Red for the money; violet for what Lyah sold. */
  readonly tone?: 'neon' | 'agent';
  /** On a phone: a card among the others, or the head of the page from edge to edge. */
  readonly phone?: 'card' | 'bleed';
  /** Its card may be taller than the scene (a longer card beside it): the scene takes the height left. */
  readonly fill?: boolean;
  /** More lines for the step read, under its total. */
  readonly more?: (index: number) => readonly (readonly [string, string])[];
  /** The figure and its words, in ink, over the sky and never crossed by the curve. */
  readonly children: ReactNode;
}

/**
 * « Le canal » (direction chosen by Charles, 21/12): the one lit place of a screen. The period's running total is a
 * neon tube over the water, which mirrors it; the period compared is a thin dotted line; the figure stands in ink above
 * them. Nothing sold: the tube is there, grey and out. The light comes on once, never under reduced motion.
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
  fill = false,
  more,
  children,
}: QuayProps): JSX.Element {
  const box = useRef<HTMLElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const [at, setAt] = useState<number | null>(null);
  const tip = useFloatingTip();
  const narrow = width < QUAY_PHONE;
  const base = QUAY_SHAPES[narrow ? phone : 'wide'];
  const shape = fill && !narrow ? stretched(base, height) : base;
  const drawing = quayDrawing(
    steps.map((step) => step.total),
    before,
    width,
    shape,
  );
  const reading = (index: number, step: QuayStep): TipContent => {
    const was = drawing.before === null ? undefined : before?.[index];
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
    const point = index === null ? undefined : drawing.points[index];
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
  const point = at === null ? undefined : drawing.points[at];
  const reach = shape.shore - shape.rise - 24;
  return (
    <figure
      className="quay"
      ref={box}
      data-tone={tone}
      data-phone={phone}
      data-lit={drawing.lit}
      {...(fill ? { 'data-fill': '' } : {})}
      style={{
        '--_scene': `${String(shape.scene)}px`,
        // What the card must hold at least: past it, the scene follows the card and never pushes it.
        '--_least': `${String(base.scene + QUAY_FOOT)}px`,
      }}
    >
      <QuayScene width={width} shape={shape} line={drawing.line} before={drawing.before} lit={drawing.lit} />
      <div className="quay__words">{children}</div>
      <div
        className="quay__plot"
        data-readout
        ref={plot}
        role="img"
        aria-label={label}
        {...(drawing.lit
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
        style={{ top: reach, height: shape.scene - reach }}
      />
      {point === undefined ? null : (
        <span
          className="quay__mark"
          aria-hidden="true"
          style={{ left: point.x, top: point.y, height: shape.shore - point.y }}
        />
      )}
      <figcaption className="quay__foot" aria-hidden="true">
        <span className="quay__axis">
          {axis.map((word, i) => (
            <span key={`${String(i)}-${word}`}>{word}</span>
          ))}
        </span>
        {/* One curve needs no key: the figure above it says what it is (Design, 22/12). */}
        {drawing.lit && drawing.before !== null ? (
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

/** The size the scene is drawn for: its box's own. */
function useSize(box: RefObject<HTMLElement | null>): { readonly width: number; readonly height: number } {
  const [size, setSize] = useState({ width: 824, height: 0 });
  useEffect(() => {
    const element = box.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width > 0)
        setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [box]);
  return size;
}

/**
 * A name as the light on the quay, in place of a curve: Lyah before her first night (« ok maquette », Charles 22/12).
 * `children` stand beside it on a computer, under it on a phone.
 */
export function QuaySign({ name, children }: { name: string; children: ReactNode }): JSX.Element {
  const box = useRef<HTMLElement>(null);
  const { width } = useSize(box);
  const shape = QUAY_SIGNS[width < QUAY_PHONE ? 'phone' : 'wide'];
  return (
    <section
      className="quay quay--sign"
      ref={box}
      data-tone="agent"
      data-phone="bleed"
      data-lit="true"
      aria-label={name}
    >
      <QuayScene
        width={width}
        shape={shape}
        line={`M-60 ${String(shape.shore - 1)}H${String(width + 60)}`}
        before={null}
        lit
        sign={name}
        signShape={shape}
      />
      <div className="quay__beside">{children}</div>
    </section>
  );
}

/** The picture alone, drawn once for a size and a set of figures: reading a day never paints the water again. */
const QuayScene = memo(function QuayScene({
  width,
  shape,
  line,
  before,
  lit,
  sign,
  signShape,
}: {
  width: number;
  shape: QuayShape;
  /** A name standing on the shore, mirrored with the line. */
  sign?: string;
  signShape?: QuaySignShape;
} & Pick<QuayDrawing, 'line' | 'before' | 'lit'>): JSX.Element {
  const id = useId();
  const { scene, shore } = shape;
  const paint = (name: string): string => `url(#${id}${name})`;
  // A name lies shorter on the water than a curve does: seen from the quay, it is foreshortened.
  const depth = signShape?.depth ?? 1;
  const letters = (className: string, filter?: string): JSX.Element | null =>
    sign === undefined || signShape === undefined ? null : (
      <text
        className={`quay__sign ${className}`}
        x={signShape.left}
        y={shore - signShape.size * 0.13}
        fontSize={signShape.size}
        {...(filter === undefined ? {} : { filter: paint(filter) })}
      >
        {sign}
      </text>
    );
  const water = { x: 0, y: shore, width, height: scene - shore };
  return (
    <svg
      className="quay__scene"
      width={width}
      height={scene}
      viewBox={`0 0 ${String(width)} ${String(scene)}`}
      aria-hidden="true"
    >
      <defs>
        <filter id={`${id}far`} x="-10%" y="-80%" width="120%" height="260%">
          <feGaussianBlur stdDeviation="20" />
        </filter>
        <filter id={`${id}near`} x="-10%" y="-50%" width="120%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter
          id={`${id}ripple`}
          filterUnits="userSpaceOnUse"
          x="0"
          y={shore - 120}
          width={width}
          height={scene - shore + 240}
        >
          <feTurbulence type="fractalNoise" baseFrequency=".006 .085" numOctaves="2" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="20" xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation="5 1.6" />
        </filter>
        <linearGradient id={`${id}sky`} x2="0" y2="1">
          <stop offset="0" className="quay__sky-top" />
          <stop offset="1" className="quay__sky-low" />
        </linearGradient>
        <linearGradient id={`${id}water`} x2="0" y2="1">
          <stop offset="0" className="quay__water-top" />
          <stop offset="1" className="quay__water-low" />
        </linearGradient>
        <linearGradient id={`${id}fade`} x2="0" y2="1">
          <stop offset="0" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity=".12" />
        </linearGradient>
        <mask id={`${id}deep`} maskUnits="userSpaceOnUse" {...water}>
          <rect {...water} fill={paint('fade')} />
        </mask>
        <clipPath id={`${id}bed`}>
          <rect {...water} />
        </clipPath>
      </defs>
      <rect width={width} height={shore} fill={paint('sky')} />
      <rect {...water} fill={paint('water')} />
      <g clipPath={paint('bed')}>
        {lit ? (
          <g className="quay__light" mask={paint('deep')}>
            <g filter={paint('ripple')}>
              <g transform={`translate(0 ${String((1 + depth) * shore)}) scale(1 ${String(-depth)})`}>
                <path className="quay__mirror" d={line} />
                <path className="quay__mirror quay__mirror--wide" d={line} />
                {letters('quay__sign--mirror')}
              </g>
            </g>
          </g>
        ) : null}
        {quayStreaks(width, shape).map((streak) => (
          <path
            key={`${String(streak.x)}-${String(streak.y)}`}
            className="quay__streak"
            data-pale={streak.pale}
            d={`M${streak.x.toFixed(0)} ${streak.y.toFixed(0)}h${streak.length.toFixed(0)}`}
            strokeWidth={streak.weight.toFixed(1)}
            opacity={streak.light.toFixed(2)}
          />
        ))}
      </g>
      <path className="quay__shore" d={`M0 ${String(shore)}H${String(width)}`} />
      {before === null ? null : <path className="quay__before" d={before} />}
      {lit ? (
        <g className="quay__light">
          <path className="quay__halo quay__halo--far" d={line} filter={paint('far')} />
          <path className="quay__halo quay__halo--near" d={line} filter={paint('near')} />
          <path className="quay__tube" d={line} />
          <path className="quay__core" d={line} />
          {letters('quay__sign--far', 'far')}
          {letters('quay__sign--near', 'near')}
          {letters('quay__sign--lit')}
        </g>
      ) : (
        <path className="quay__tube quay__tube--out" d={line} />
      )}
    </svg>
  );
});
