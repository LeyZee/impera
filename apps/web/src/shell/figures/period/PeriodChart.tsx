import {
  useEffect,
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

import { readoutNext, readoutStep, useReadoutRelease } from '../readout';
import { useFloatingTip } from '../tip';

import {
  columnPath,
  linePath,
  periodDrawing,
  runningTotals,
  type PeriodDrawing,
  type PeriodFigures,
} from './geometry';
import '../quay/quay.css';
import './period.css';

/** The objective in words over its line: « Objectif 2 900 € » « atteint vers le 29 déc. », shorter on a phone. */
export interface GoalWords {
  readonly name: string;
  readonly words: string | null;
  readonly brief: string | null;
}

export interface PeriodChartProps extends PeriodFigures {
  /** The chart in words, for whoever does not see it. */
  readonly label: string;
  readonly names: { readonly now: string; readonly before: string };
  readonly format: (value: number) => string;
  /** The scale's figures, without their unit on a phone. */
  readonly brief: (value: number) => string;
  /** A projection, never to the unit: « ≈ 3 200 € ». */
  readonly about: (value: number) => string;
  /** How a step is named, in the tip: « Mer. 23 déc. », and the same step of the period compared: « 23 nov. ». */
  readonly title: (index: number) => string;
  readonly beforeTitle: (index: number) => string;
  /** « dont ce jour », under a running total. */
  readonly within: string;
  /** The dates written under the chart, and the room each takes beside now's word. */
  readonly ticks: readonly { readonly index: number; readonly text: string }[];
  readonly tickRoom: number;
  /** « auj. » under the step now stands on; null for a period that is over. */
  readonly nowWord: string | null;
  readonly goalWords: GoalWords | null;
  /** The revenue is the lit curve; any other figure is flat, in ink. */
  readonly tone: 'neon' | 'ink';
}

const NARROW = 560;
/** How far from the frame's end a tip still reaches the names written there. */
const TIP_REACH = 400;
/** A phone's page margin. */
const MARGIN = 16;

/**
 * This period against the whole of the one before in one frame: the lit running total, the dotted line of where it goes
 * at this pace, the objective across, each name written at its own line's end; or each step's column before the one it
 * is compared with. Read under the mouse, the finger or the arrows, past now included (the pace's value).
 */
export function PeriodChart(props: PeriodChartProps): JSX.Element {
  const { mode, now, before, total, projected, slots, average, tone, names, format, about } = props;
  const box = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const [at, setAt] = useState<number | null>(null);
  const tip = useFloatingTip();
  const narrow = size.width < NARROW;
  const drawing = periodDrawing(props, { ...size, narrow });
  const byStep = mode === 'step';
  const lit = total > 0;
  const totals = runningTotals(now);
  const beforeTotals = runningTotals(before ?? []);

  /** What a step holds: its value now or at this pace, and the one compared. */
  const valuesAt = (index: number): { value: number | null; coming: boolean; was: number | null } => {
    const coming = index >= now.length;
    const last = now.length - 1;
    const value = coming
      ? byStep || projected === null || index >= slots
        ? null
        : total + ((projected - total) * (index - last)) / (slots - 1 - last)
      : byStep
        ? (now[index] ?? null)
        : index === last
          ? total
          : (totals[index] ?? null);
    return { value, coming, was: (byStep ? before?.[index] : beforeTotals[index]) ?? null };
  };

  const read = (index: number | null): void => {
    const element = box.current;
    const held = index === null ? null : valuesAt(index);
    if (index === null || element === null || held === null || (held.value === null && held.was === null)) {
      setAt(null);
      tip.hide();
      return;
    }
    setAt(index);
    const { value, coming, was } = held;
    const rows: [string, string][] = [];
    const rowColours: (string | undefined)[] = [];
    const say = (name: string, words: string, colour?: string): void => {
      rows.push([name, words]);
      rowColours.push(colour);
    };
    if (value !== null)
      say(coming ? 'à ce rythme' : names.now, coming ? about(value) : format(value), 'var(--nv-ink)');
    const own = now[index];
    if (!coming && !byStep && own != null) say(props.within, `+${format(own)}`);
    if (was !== null)
      say(byStep ? props.beforeTitle(index) : names.before, format(was), 'var(--nv-ink-faint)');
    if (value !== null && was !== null) {
      const gap = value - was;
      const sign = gap > 0 ? '+' : gap < 0 ? '−' : '';
      // « ≈ +450 € »: the sign belongs to the amount, not to the « about ».
      say(
        'écart',
        coming
          ? about(Math.abs(gap)).replace(/\d/u, (digit) => `${sign}${digit}`)
          : `${sign}${format(Math.abs(gap))}`,
      );
    }
    const title = index < slots ? props.title(index) : props.beforeTitle(index);
    tip.show({ title: byStep ? title : `${title}, cumulé`, rows, rowColours, compact: narrow }, element, {
      marker: element.getBoundingClientRect().left + drawing.x(index),
    });
  };
  const pick = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const area = event.currentTarget.getBoundingClientRect();
    const place = (event.clientX - area.left - drawing.left) / drawing.step;
    const index = byStep ? Math.floor(place) : Math.round(place) - 1;
    read(Number.isFinite(index) ? Math.min(drawing.count - 1, Math.max(0, index)) : 0);
  };
  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = readoutStep(event.key, drawing.count);
    if (step === null) return;
    event.preventDefault();
    read(
      at === null && Math.abs(step) === 1
        ? Math.max(0, now.length - 1)
        : readoutNext(at, step, drawing.count),
    );
  };
  useReadoutRelease(box, at !== null, () => {
    read(null);
  });

  const held = at === null ? null : valuesAt(at);
  const end = drawing.now.at(-1);
  // The tip says both names itself where it stands over them.
  const covered = at !== null && (narrow || drawing.x(at) > drawing.right - TIP_REACH);
  return (
    <div
      className="period-chart quay__colours"
      data-tone={tone}
      data-mode={mode}
      data-readout
      ref={box}
      role="img"
      aria-label={props.label}
      tabIndex={0}
      onKeyDown={onKey}
      onBlur={() => {
        read(null);
      }}
      onPointerMove={pick}
      onPointerDown={pick}
      onPointerLeave={(event: ReactPointerEvent) => {
        if (event.pointerType === 'mouse') read(null);
      }}
    >
      <svg width={size.width} height={size.height} aria-hidden="true">
        <Scale {...props} drawing={drawing} height={size.height} narrow={narrow} />
        {byStep ? (
          <Columns now={now} before={before} drawing={drawing} at={at} />
        ) : (
          <Curves drawing={drawing} size={size} lit={lit} tone={tone} />
        )}
        {byStep && lit && average !== null && now.length > 1 ? (
          <>
            <line
              className="period-chart__goal period-chart__late"
              x1={drawing.left}
              x2={drawing.right}
              y1={drawing.y(average)}
              y2={drawing.y(average)}
            />
            <Name
              x={drawing.right}
              y={drawing.y(average) - 8}
              value={format(average)}
              word={narrow ? 'moy.' : 'en moyenne'}
            />
          </>
        ) : null}
        {byStep ? null : <Goal {...props} drawing={drawing} narrow={narrow} />}
        {drawing.labels.map((label) => {
          const mine = label.end === 'before';
          const value = mine ? format(beforeTotals.at(-1) ?? 0) : about(projected ?? 0);
          const word = mine ? names.before : 'projection';
          // A phone has no room for both on one line where a curve passes over: the name goes under the amount.
          const broken = narrow && label.under;
          return (
            <Name
              key={label.end}
              x={drawing.right}
              y={label.y}
              value={value}
              word={word}
              broken={broken}
              covered={covered}
            />
          );
        })}
      </svg>
      {byStep && before !== null ? (
        <span className="period-chart__keys" aria-hidden="true">
          <span>{names.now}</span>
          <span data-before="">{names.before}</span>
        </span>
      ) : null}
      {byStep || !lit || end === undefined ? null : (
        <span
          className="period-chart__now period-chart__late"
          style={{ left: end.x, top: end.y }}
          aria-hidden="true"
        />
      )}
      {at === null || held === null || byStep ? null : (
        <span aria-hidden="true">
          <span
            className="period-chart__hair"
            style={{ left: drawing.x(at), top: drawing.top - 8, height: drawing.floor - drawing.top + 8 }}
          />
          {held.was === null ? null : (
            <span className="period-chart__dot" style={{ left: drawing.x(at), top: drawing.y(held.was) }} />
          )}
          {held.value === null ? null : (
            <span
              className={held.coming ? 'period-chart__dot' : 'period-chart__now'}
              data-coming={held.coming ? '' : undefined}
              style={{ left: drawing.x(at), top: drawing.y(held.value) }}
            />
          )}
        </span>
      )}
      {tip.element}
    </div>
  );
}

/** The amount in bold and what it is, at the end of its line. */
function Name({
  x,
  y,
  value,
  word,
  broken = false,
  covered = false,
}: {
  x: number;
  y: number;
  value: string;
  word: string;
  broken?: boolean;
  covered?: boolean;
}): JSX.Element {
  return (
    <text
      className="period-chart__name period-chart__late"
      data-covered={covered ? '' : undefined}
      x={x}
      y={y}
      textAnchor="end"
    >
      {value}
      {broken ? (
        <tspan className="period-chart__word" x={x} dy={15}>
          {word}
        </tspan>
      ) : (
        <tspan className="period-chart__word"> {word}</tspan>
      )}
    </text>
  );
}

function Scale({
  drawing,
  height,
  narrow,
  format,
  brief,
  ticks,
  tickRoom,
  nowWord,
  now,
}: PeriodChartProps & { drawing: PeriodDrawing; height: number; narrow: boolean }): JSX.Element {
  const here = nowWord === null ? null : drawing.x(now.length - 1);
  return (
    <>
      {drawing.scale.map((value) => (
        <g key={value}>
          <line
            className="period-chart__grid"
            x1={drawing.left}
            x2={drawing.right}
            y1={drawing.y(value)}
            y2={drawing.y(value)}
          />
          {/* On a phone, from the page's margin, where the card's words start. */}
          <text
            x={narrow ? MARGIN : drawing.left - 12}
            y={drawing.y(value) + 4}
            textAnchor={narrow ? 'start' : 'end'}
          >
            {narrow ? brief(value) : format(value)}
          </text>
        </g>
      ))}
      {ticks.map(({ index, text }) => {
        const x = drawing.x(index);
        if (here !== null && Math.abs(x - here) < tickRoom) return null;
        // The last date ends with the frame, never past it.
        const last = index === drawing.count - 1 && x + tickRoom / 2 > drawing.right;
        return (
          <text key={index} x={last ? drawing.right : x} y={height - 10} textAnchor={last ? 'end' : 'middle'}>
            {text}
          </text>
        );
      })}
      {here === null ? null : (
        <text className="period-chart__here" x={here} y={height - 10} textAnchor="middle">
          {nowWord}
        </text>
      )}
    </>
  );
}

function Goal({
  goal,
  goalWords,
  drawing,
  narrow,
}: PeriodChartProps & { drawing: PeriodDrawing; narrow: boolean }): JSX.Element | null {
  if (goal === null || goalWords === null) return null;
  const y = drawing.y(goal);
  const words = narrow ? goalWords.brief : goalWords.words;
  return (
    <>
      <line
        className="period-chart__goal period-chart__late"
        x1={drawing.left}
        x2={drawing.right}
        y1={y}
        y2={y}
      />
      <text className="period-chart__name period-chart__late" x={drawing.left + 2} y={y - 9}>
        {goalWords.name}
        {narrow && words !== null ? ',' : ''}
        {words === null ? null : <tspan className="period-chart__word"> {words}</tspan>}
      </text>
      {drawing.crossing === null ? null : (
        <circle
          className="period-chart__crossing period-chart__late"
          cx={drawing.crossing.x}
          cy={drawing.crossing.y}
          r={4.5}
        />
      )}
    </>
  );
}

/** Each step's column before the one it is compared with, wider and grey behind it. */
function Columns({
  now,
  before,
  drawing,
  at,
}: Pick<PeriodChartProps, 'now' | 'before'> & { drawing: PeriodDrawing; at: number | null }): JSX.Element {
  const id = useId();
  const { step, x, y, top, floor, count } = drawing;
  const wide = Math.min(30, step * 0.76);
  const thin = Math.min(18, step * 0.46);
  return (
    <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={top} y2={floor}>
          <stop className="period-chart__bar-top" />
          <stop className="period-chart__bar-low" offset="1" />
        </linearGradient>
      </defs>
      {Array.from({ length: count }, (_, i) => (
        <g key={i} className="period-chart__step" data-on={at === i ? '' : undefined} style={{ '--_i': i }}>
          <rect
            className="period-chart__band"
            x={x(i) - step / 2}
            y={top - 6}
            width={step}
            height={floor - top + 6}
            rx={5}
          />
          <path className="period-chart__was-bar" d={columnPath(x(i), wide, y(before?.[i] ?? 0), floor)} />
          <path
            className="period-chart__bar"
            fill={`url(#${id})`}
            d={columnPath(x(i), thin, y(now[i] ?? 0), floor)}
          />
        </g>
      ))}
    </>
  );
}

function Curves({
  drawing,
  size,
  lit,
  tone,
}: {
  drawing: PeriodDrawing;
  size: { width: number; height: number };
  lit: boolean;
  tone: 'neon' | 'ink';
}): JSX.Element {
  const id = useId();
  const { now, before, projection, left, floor } = drawing;
  const line = linePath(now);
  const end = now.at(-1);
  const was = before.at(-1);
  // The light spreads past the line's own box, flat as it may be.
  const wide = {
    filterUnits: 'userSpaceOnUse' as const,
    x: -80,
    y: -80,
    width: size.width + 160,
    height: size.height + 160,
  };
  return (
    <>
      <path className="period-chart__was period-chart__run" d={linePath(before)} />
      {was === undefined ? null : (
        <circle className="period-chart__was-end period-chart__late" cx={was.x} cy={was.y} r={3.5} />
      )}
      {projection === null || !lit ? null : (
        <path className="period-chart__ahead period-chart__late" d={linePath(shortened(projection))} />
      )}
      {end === undefined ? null : !lit ? (
        <path className="period-chart__out" d={line} />
      ) : (
        <g className="period-chart__run">
          <defs>
            <filter id={`${id}far`} {...wide}>
              <feGaussianBlur stdDeviation="13" />
            </filter>
            <filter id={`${id}near`} {...wide}>
              <feGaussianBlur stdDeviation="3.5" />
            </filter>
            <linearGradient
              id={`${id}under`}
              gradientUnits="userSpaceOnUse"
              x1={0}
              x2={0}
              y1={end.y}
              y2={floor}
            >
              <stop className="quay__under-top" />
              <stop className="quay__under-low" offset="1" />
            </linearGradient>
          </defs>
          <path fill={`url(#${id}under)`} d={`${line}V${String(floor)}H${String(left)}z`} />
          {tone === 'ink' ? null : (
            <>
              <path className="period-chart__halo" d={line} strokeWidth={13} filter={`url(#${id}far)`} />
              <path
                className="period-chart__halo period-chart__halo--near"
                d={line}
                strokeWidth={6}
                filter={`url(#${id}near)`}
              />
            </>
          )}
          <path className="period-chart__tube" d={line} />
          {tone === 'ink' ? null : <path className="period-chart__core" d={line} />}
        </g>
      )}
    </>
  );
}

/** The pace starts clear of the lamp of now. */
function shortened([from, to]: readonly [PeriodPoint, PeriodPoint]): [PeriodPoint, PeriodPoint] {
  const width = to.x - from.x;
  const room = Math.min(11, width / 2);
  return [{ x: from.x + room, y: from.y + (width === 0 ? 0 : ((to.y - from.y) * room) / width) }, to];
}
type PeriodPoint = PeriodDrawing['now'][number];

/** The box the chart is drawn for: its own, as the card gives it. */
export function useSize(
  box: RefObject<HTMLElement | null>,
  start = { width: 824, height: 318 },
): { readonly width: number; readonly height: number } {
  const [size, setSize] = useState(start);
  useEffect(() => {
    const element = box.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width > 0 && height > 0)
        setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [box]);
  return size;
}
