import { linePath, type ChartPoint } from '@impera/design-system';

/*
 * The drawing of the lit curve (Charles, 23/12: « juste la courbe en néon »). Pure, so that the tests read it without a
 * browser; every figure is a pixel of the hero's box.
 */

/** The hero's proportions: how tall the picture is, how high the curve may climb, how tall it is with nothing to draw. */
export interface QuayShape {
  readonly scene: number;
  readonly rise: number;
  readonly out: number;
}

/** On a computer; on a phone in a card; on a phone from edge to edge, the page's own head. */
export const QUAY_SHAPES = {
  wide: { scene: 290, rise: 112, out: 196 },
  card: { scene: 246, rise: 62, out: 184 },
  bleed: { scene: 370, rise: 104, out: 266 },
} as const satisfies Record<string, QuayShape>;

/**
 * A period read up to now, its objective hung at its end: on a computer, on a phone, on a phone too short to hold
 * the whole hero above its first gesture, and at the head of the creator's page, which holds on one screen of her phone,
 * short or not.
 */
export const QUAY_SPANS = {
  wide: { scene: 320, rise: 150, out: 228 },
  phone: { scene: 280, rise: 68, out: 212 },
  short: { scene: 246, rise: 42, out: 204 },
  slim: { scene: 214, rise: 48, out: 170 },
  low: { scene: 184, rise: 26, out: 154 },
} as const satisfies Record<string, QuayShape>;
/** A phone's screen under this height takes the short shape. */
export const QUAY_SHORT_SCREEN = 790;
/** On a computer the figure and its words stand in this corner: the curve never climbs into it. */
const WORDS = { width: 380, bottom: 196 } as const;

/** A name standing alone in place of the curve: its letters' height and where they start. */
export interface QuaySignShape {
  readonly scene: number;
  readonly size: number;
  readonly left: number;
}
export const QUAY_SIGNS = {
  wide: { scene: 300, size: 210, left: 56 },
  phone: { scene: 190, size: 150, left: 20 },
} as const satisfies Record<string, QuaySignShape>;

/** Under this width the hero takes its phone's proportions. */
export const QUAY_PHONE = 560;

/** How far above the picture's foot nothing sold stands: the light's halo is never cut there. */
const FLOOR = 32;
/** How far the light runs past the edges it has no end at. */
const PAST_EDGE = 60;
/** The objective's ring ends on the margin of the words over it, on a computer and on a phone. */
const GOAL_INSET = { wide: 38, phone: 22 } as const;

/** A period still running: how many steps it holds in all, and what it aims at. */
export interface QuaySpan {
  /** The steps of the whole period: the curve stops where now is, the rest stays empty. */
  readonly slots: number;
  /** The running total aimed at by the last step; null without an objective. */
  readonly goal: number | null;
}

export interface QuayDrawing {
  /** The picture's height: lower when a grey line is all there is to see. */
  readonly scene: number;
  /** Each step read by the pointer, inside the box. */
  readonly points: readonly ChartPoint[];
  readonly line: string;
  /** What lies under the curve, down to the picture's foot; null while it is out. */
  readonly area: string | null;
  readonly before: string | null;
  /** Where the curve stops, before the picture's right edge; null when it runs past it. */
  readonly end: ChartPoint | null;
  /** Where the objective hangs; null without one, or once it is passed. */
  readonly goal: ChartPoint | null;
  /** The step that passed the objective; null while it is ahead. */
  readonly passed: ChartPoint | null;
  /** Something was sold: without it the line lies grey and out. */
  readonly lit: boolean;
}

/**
 * The running totals as a curve; `before` on the same steps and scale. Without a span, from edge to edge, the last step
 * being now; with one, from the left edge to now, the objective hung at the period's end.
 */
export function quayDrawing(
  totals: readonly number[],
  before: readonly number[] | null,
  width: number,
  shape: QuayShape,
  span: QuaySpan | null = null,
): QuayDrawing {
  const count = Math.max(1, totals.length);
  const behind = (before ?? []).slice(0, count);
  const last = totals.at(-1) ?? 0;
  const aim = span !== null && span.goal !== null && span.goal > 0 ? span.goal : null;
  const ahead = aim !== null && last < aim;
  const top = Math.max(1, aim ?? 0, ...totals, ...behind) * (span === null || ahead ? 1 : 1.06);
  const slots = Math.max(count, span?.slots ?? 0);
  const xOf = (i: number): number => {
    if (span !== null) return ((i + 1) / slots) * width;
    // A lone first step stands at the right edge, risen from nothing: one point draws no line.
    return count === 1 ? width : (i / (count - 1)) * width;
  };
  const lit = totals.some((value) => value > 0);
  const comparable = behind.some((value) => value > 0) && (span !== null || behind.length > 1);
  const scene = lit || comparable || aim !== null ? shape.scene : shape.out;
  const floor = scene - FLOOR;
  let rise: number = shape.rise;
  if (span !== null && width >= QUAY_PHONE) {
    // The highest step under the words: the whole curve lies lower rather than cross them.
    const under = [totals, behind].flatMap((values) =>
      values.filter((_, i) => xOf(i) < WORDS.width).map((value) => value / top),
    );
    const highest = Math.max(0, ...under);
    if (highest > 0) rise = Math.min(rise, (floor - WORDS.bottom) / highest);
  }
  const yOf = (value: number): number => floor - (Math.max(0, value) / top) * rise;
  const place = (values: readonly number[]): ChartPoint[] =>
    values.map((value, i) => ({ x: xOf(i), y: yOf(value) }));
  const fromEdge = (points: readonly ChartPoint[]): ChartPoint[] =>
    span !== null || count === 1 ? [{ x: 0, y: floor }, ...points] : [...points];
  const drawn = (points: readonly ChartPoint[]): ChartPoint[] => past(points, width, span === null);

  const points = place(totals);
  const line = drawn(
    lit
      ? fromEdge(points)
      : [
          { x: 0, y: floor },
          { x: width, y: floor },
        ],
  );
  const end = points.at(-1);
  const passedAt = aim === null ? -1 : totals.findIndex((value) => value >= aim);
  return {
    scene,
    points,
    line: linePath(line),
    area: lit ? `${linePath(line)}V${String(scene)}H${String(-PAST_EDGE)}Z` : null,
    before: comparable ? linePath(drawn(span === null ? place(behind) : fromEdge(place(behind)))) : null,
    end: span === null || !lit ? null : (end ?? null),
    goal: ahead ? { x: width - GOAL_INSET[width < QUAY_PHONE ? 'phone' : 'wide'], y: yOf(aim) } : null,
    passed: passedAt < 0 ? null : (points[passedAt] ?? null),
    lit,
  };
}

/** The curve has no visible end where the picture cuts it: at the left, and at the right when nothing is ahead. */
function past(points: readonly ChartPoint[], width: number, right: boolean): ChartPoint[] {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) return [];
  return [{ x: -PAST_EDGE, y: first.y }, ...points, ...(right ? [{ x: width + PAST_EDGE, y: last.y }] : [])];
}
