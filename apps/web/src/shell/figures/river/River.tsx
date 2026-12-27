import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type JSX,
  type PointerEvent,
  type ReactNode,
} from 'react';

import { useFloatingTip, type TipContent } from '../tip';

import { riverLayout, type RiverFlow } from './geometry';
import './river.css';

import { cn } from '@/lib/utils';
import { Icon } from '@/shell/Icon';

/** What a figure over the river reads: null when nobody can know it, which a dash says. */
export interface RiverFigure {
  readonly value: string | null;
  readonly note: ReactNode;
}

export interface RiverLane extends RiverFlow {
  /** A CSS colour: its network's, wherever it is drawn. */
  readonly colour: string;
  /** Whole, for a screen reader, a phone's list and the tip (« Instagram, bio »). */
  readonly name: string;
  /** Where it starts, beside the lane; null for one that starts nowhere known. */
  readonly from: { readonly glyph: ReactNode; readonly label: string; readonly note: string } | null;
  /** Where it ends, beside the last column; null for one that ends before it. */
  readonly to: { readonly count: string; readonly value: string; readonly note: string | null } | null;
  /** The four figures while the hand is on it. */
  readonly figures: readonly [RiverFigure, RiverFigure, RiverFigure, RiverFigure];
  /** What it says under the hand, before the platform and on it. */
  readonly tips: { readonly before: TipContent; readonly after: TipContent };
  /** Opens what is known of it. */
  readonly onOpen: (() => void) | null;
  /** A lane it goes on in: lit with it. */
  readonly flowsInto?: string | undefined;
}

export interface RiverHead {
  readonly label: string;
  /** At rest; an animated figure most often. */
  readonly value: ReactNode;
  readonly note: ReactNode;
}

/** The width drawn before it is measured, and where nothing measures it (a test). */
const FIRST_WIDTH = 1080;

/**
 * The river: how many people start from each place, reach the platform, become fans, and what they bring, one lane per
 * place, all on one scale. The lane under the hand, the finger or the keyboard runs, the others step back and the four
 * figures become its own. A wide screen says the rest in the floating tip; a phone, where a tip would hide the lanes,
 * under the drawing.
 */
export function River({
  label,
  heads,
  lanes,
  hub,
  narrow,
}: {
  /** What the drawing shows, for a screen reader. */
  label: string;
  heads: readonly [RiverHead, RiverHead, RiverHead, RiverHead];
  lanes: readonly RiverLane[];
  /** The channel some lanes pour into. */
  hub: {
    readonly glyph: ReactNode;
    readonly label: string;
    readonly note: string;
    readonly colour: string;
  } | null;
  narrow: boolean;
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FIRST_WIDTH);
  const [lit, setLit] = useState<string | null>(null);
  const [step, setStep] = useState<'before' | 'after'>('before');
  const tip = useFloatingTip();
  const hatch = useId();

  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return undefined;
    const measure = (): void => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => {
      watch.disconnect();
    };
  }, []);

  const river = riverLayout(lanes, width, narrow);
  const laneOf = new Map(lanes.map((lane) => [lane.key, lane]));
  const current = lit === null ? undefined : laneOf.get(lit);
  const out = lanes.find((lane) => lane.kind === 'out');
  const isOn = (key: string): boolean => key === lit || (lit !== null && laneOf.get(lit)?.flowsInto === key);
  const state = (key: string): string | undefined => (isOn(key) ? 'is-on' : undefined);

  const read = (lane: RiverLane, at: 'before' | 'after', element: Element | null): void => {
    setLit(lane.key);
    setStep(at);
    if (narrow || element === null) return;
    // Under its ribbon, never on it; those of the channel share the lowest one, so that its box stays in sight.
    const under = lane.kind === 'in' ? (lanes.findLast(({ kind }) => kind === 'in') ?? lane) : lane;
    const ribbons = box.current?.querySelectorAll('[data-ribbon]') ?? [];
    const ribbon = [...ribbons].find((one) => one.getAttribute('data-ribbon') === `${under.key} ${at}`);
    tip.show(lane.tips[at], ribbon ?? element, { around: true });
  };
  const rest = (): void => {
    setLit(null);
    tip.hide();
  };
  /** The same answer to the mouse, the finger and the keyboard, wherever the lane shows. */
  const hand = (lane: RiverLane, at: 'before' | 'after') => ({
    onPointerMove: (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && (lit !== lane.key || step !== at))
        read(lane, at, event.currentTarget);
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') rest();
    },
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') read(lane, at, event.currentTarget);
    },
  });
  const focus = (lane: RiverLane, at: 'before' | 'after') => ({
    onFocus: (event: FocusEvent) => {
      if (event.target.matches(':focus-visible')) read(lane, at, event.currentTarget);
    },
    onBlur: () => {
      if (!narrow) rest();
    },
  });

  const { hub: hubAt } = river;
  const across = new Map(river.flows.map((flow) => [flow.key, flow.across]));
  const pinned = current?.tips[step];
  const [, , , money] = heads;

  return (
    <div className="river" data-narrow={narrow ? '' : undefined} data-lit={lit === null ? undefined : ''}>
      <div className="river__heads" aria-live="off">
        {heads.map((head, i) => {
          const its = current?.figures[i];
          const at = [0, river.middle - 2, river.end - 2, river.end + 134][i] ?? 0;
          const down = [river.start, river.middle, river.end][i] ?? 0;
          return (
            <div
              key={head.label}
              className="river__head"
              data-last={i === 3 ? '' : undefined}
              data-unknown={its?.value === null ? '' : undefined}
              style={narrow ? { top: down } : { left: at }}
            >
              <span className="river__name">{head.label}</span>
              {/* Kept while a lane is read: the figure at rest does not count up again after each hover. */}
              <b className="river__figure nv-num" hidden={its !== undefined}>
                {head.value}
              </b>
              <small className="river__note nv-num" hidden={its !== undefined}>
                {head.note}
              </small>
              {its === undefined ? null : (
                <>
                  <b className="river__figure nv-num">{its.value ?? '–'}</b>
                  <small className="river__note nv-num">{its.note}</small>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="river__box" ref={box} style={{ height: river.height }} role="group" aria-label={label}>
        <svg className="river__drawing" width={width} height={river.height}>
          <defs>
            <pattern
              id={hatch}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect className="river__hatch" width="2.4" height="6" />
            </pattern>
          </defs>
          {narrow
            ? null
            : [river.start, river.middle, river.end].map((x) => (
                <line key={x} className="river__guide" x1={x} x2={x} y1={0} y2={river.height} />
              ))}
          {river.flows.map((flow) => {
            const lane = laneOf.get(flow.key);
            if (lane === undefined || flow.parts.length === 0) return null;
            return (
              <g
                key={flow.key}
                className={cn('river__flow', state(flow.key))}
                style={{ '--_c': lane.colour }}
                aria-hidden="true"
              >
                {flow.parts.map((part) => (
                  <g key={part.step} data-ribbon={`${lane.key} ${part.step}`} {...hand(lane, part.step)}>
                    <path className="river__hit" d={part.hit} />
                    <path
                      className="river__water"
                      d={part.d}
                      {...(part.guessed && { 'data-guessed': '', style: { fill: `url(#${hatch})` } })}
                    />
                    <path className="river__motion" d={part.motion} strokeWidth={part.motionWidth} />
                  </g>
                ))}
                {flow.bars.map((bar) => (
                  <rect key={`${String(bar.x)}-${String(bar.y)}`} className="river__bar" rx={2} {...bar} />
                ))}
              </g>
            );
          })}
        </svg>

        {lanes.map((lane) => {
          if (lane.from === null) return null;
          const at = across.get(lane.key) ?? 0;
          return (
            <button
              key={lane.key}
              type="button"
              className={cn('river__from', state(lane.key))}
              data-quiet={lane.start === 0 ? '' : undefined}
              aria-label={`${lane.name} : ${lane.from.note}`}
              style={narrow ? { left: at } : { top: at, width: river.start - 14 }}
              {...hand(lane, 'before')}
              {...focus(lane, 'before')}
              onClick={() => {
                setLit(lane.key);
                setStep('before');
              }}
            >
              <span className="river__place">
                {lane.from.glyph}
                {lane.from.label}
              </span>
              {narrow ? null : <small className="nv-num">{lane.from.note}</small>}
            </button>
          );
        })}

        {hub === null || hubAt === null ? null : (
          <button
            type="button"
            className={cn('river__hub', out !== undefined && isOn(out.key) && 'is-on')}
            aria-label={`${hub.label} : ${hub.note}`}
            data-tight={hubAt.tight ? '' : undefined}
            style={{
              '--_c': hub.colour,
              ...(narrow
                ? { left: hubAt.across, top: hubAt.from, height: hubAt.to - hubAt.from }
                : { left: hubAt.from, top: hubAt.across, width: hubAt.to - hubAt.from }),
            }}
            {...(out === undefined ? {} : { ...hand(out, 'before'), ...focus(out, 'before') })}
            onClick={() => {
              if (out !== undefined) setLit(out.key);
              setStep('before');
            }}
          >
            {hub.glyph}
            {narrow ? null : (
              <span>
                {hub.label}
                {hubAt.tight ? null : <small className="nv-num">{hub.note}</small>}
              </span>
            )}
          </button>
        )}

        {narrow
          ? null
          : lanes.map((lane) => {
              if (lane.to === null) return null;
              const words = (
                <>
                  <b className="river__count nv-num">{lane.to.count}</b>
                  <span className="river__worth">
                    <span className="nv-num">{lane.to.value}</span>
                    {lane.to.note === null ? null : <small className="nv-num">{lane.to.note}</small>}
                  </span>
                  {lane.onOpen === null ? null : <Icon name="next" />}
                </>
              );
              const shared = {
                className: cn('river__to', state(lane.key)),
                style: { left: river.end + 14, top: across.get(lane.key) ?? 0 },
                ...hand(lane, 'after'),
              };
              return lane.onOpen === null ? (
                <div key={lane.key} {...shared}>
                  {words}
                </div>
              ) : (
                <button
                  key={lane.key}
                  type="button"
                  aria-label={`${lane.name} : ${lane.to.count} fans, ${lane.to.value}`}
                  {...shared}
                  {...focus(lane, 'after')}
                  onClick={lane.onOpen}
                >
                  {words}
                </button>
              );
            })}

        {narrow
          ? null
          : lanes.map((lane) => {
              const flow = river.flows.find((one) => one.key === lane.key);
              if (lane.leak === undefined || flow === undefined || flow.parts.length === 0) return null;
              const top = Math.min(...flow.bars.map((bar) => bar.y));
              return (
                <span
                  key={lane.key}
                  className={cn('river__leak', state(lane.key))}
                  style={{ left: river.start + 16, top: top - 22 }}
                >
                  {lane.leak}
                </span>
              );
            })}
      </div>

      {narrow ? (
        <>
          <div className="river__pin" aria-live="polite">
            {current === undefined || pinned === undefined ? (
              <>
                <p className="river__pin-row">
                  <span>{money.label}</span>
                  <b className="river__pin-total nv-num">{money.value}</b>
                </p>
                <p className="river__pin-aside nv-num">{money.note}</p>
                <p className="river__pin-aside">Touche un flux pour le suivre.</p>
              </>
            ) : (
              <>
                <p className="river__pin-title">{pinned.title}</p>
                {pinned.text === undefined ? null : <p className="river__pin-lead">{pinned.text}</p>}
                {pinned.rows?.map(([word, value]) => (
                  <p key={word} className="river__pin-row">
                    <span>{word}</span>
                    <b className="nv-num">{value}</b>
                  </p>
                ))}
                {pinned.aside === undefined ? null : <p className="river__pin-aside">{pinned.aside}</p>}
              </>
            )}
          </div>
          <ul className="river__ends">
            {lanes.map((lane) => {
              if (lane.to === null) return null;
              const words = (
                <>
                  <i
                    className="nv-key"
                    data-hatched={lane.kind === 'rest' ? '' : undefined}
                    style={{ '--_c': lane.colour }}
                    aria-hidden="true"
                  />
                  <span className="river__end-words">
                    {lane.name}
                    <small className="nv-num">
                      {lane.to.count} fans
                      {lane.kind === 'rest' || lane.to.note === null ? '' : `, ${lane.to.note}`}
                    </small>
                  </span>
                  <b className="nv-num">{lane.kind === 'rest' ? 'inconnu' : lane.to.value}</b>
                  {lane.onOpen === null ? null : <Icon name="next" />}
                </>
              );
              return (
                <li key={lane.key}>
                  {lane.onOpen === null ? (
                    <div className="river__end">{words}</div>
                  ) : (
                    <button type="button" className="river__end" onClick={lane.onOpen}>
                      {words}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {tip.element}
    </div>
  );
}
