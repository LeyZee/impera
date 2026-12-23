import { linePath, type ChartPoint } from '@impera/design-system';

/*
 * The drawing of « Le canal » (Charles, 21/12): a curve over the water. Pure, so that the tests read it without a
 * browser; every figure is a pixel of the hero's box.
 */

/** The hero's proportions: how tall the picture is, where the water starts, how high the curve may climb. */
export interface QuayShape {
  readonly scene: number;
  readonly shore: number;
  readonly rise: number;
}

/** On a computer; on a phone in a card; on a phone from edge to edge, the page's own head. */
export const QUAY_SHAPES = {
  wide: { scene: 332, shore: 262, rise: 112 },
  card: { scene: 276, shore: 220, rise: 62 },
  bleed: { scene: 410, shore: 346, rise: 104 },
} as const satisfies Record<string, QuayShape>;

/** A name standing on the shore: its letters' height, where they start, how deep the water gives them back. */
export interface QuaySignShape extends QuayShape {
  readonly size: number;
  readonly left: number;
  readonly depth: number;
}
export const QUAY_SIGNS = {
  wide: { scene: 400, shore: 250, rise: 0, size: 210, left: 56, depth: 0.6 },
  phone: { scene: 290, shore: 196, rise: 0, size: 150, left: 20, depth: 0.6 },
} as const satisfies Record<string, QuaySignShape>;

/**
 * The Dashboard's own scene, houses across the water (« ok maquette » of 23/12): on a computer, on a phone, and on a
 * phone too short to hold the whole hero above its first gesture.
 */
export const QUAY_CITIES = {
  wide: { scene: 430, shore: 292, rise: 150 },
  phone: { scene: 356, shore: 270, rise: 68 },
  short: { scene: 286, shore: 236, rise: 42 },
} as const satisfies Record<string, QuayShape>;
/** A phone's screen under this height takes the short scene. */
export const QUAY_SHORT_SCREEN = 790;
/** On a computer the figure and its words stand in this corner: the curve never climbs into it. */
const CITY_WORDS = { width: 380, bottom: 196 } as const;

/** Under this width the hero takes its phone's proportions. */
export const QUAY_PHONE = 560;

/** The curve never touches the water, so that its light and its reflection stay two things. */
const ABOVE_WATER = 8;
/** How far the light runs past both edges: the tube has no visible end. */
const PAST_EDGE = 60;

/** A period still running: how many steps it holds in all, and what it aims at. */
export interface QuaySpan {
  /** The steps of the whole period: the curve stops where now is, the rest stays empty. */
  readonly slots: number;
  /** The running total aimed at by the last step; null without an objective. */
  readonly goal: number | null;
}

export interface QuayCityDrawing {
  /** Each step read by the pointer, inside the box. */
  readonly points: readonly ChartPoint[];
  /** The curve, risen from the shore's level at the left edge. */
  readonly now: readonly ChartPoint[];
  readonly before: readonly ChartPoint[];
  /** Where the objective hangs; null without one, or once it is passed. */
  readonly goal: ChartPoint | null;
  /** The step that passed the objective; null while it is ahead. */
  readonly passed: ChartPoint | null;
  readonly lit: boolean;
}

/** How far above the water the lowest step stands. */
const CITY_FLOOR = 26;
/** The objective's ring ends on the margin of the words over it, on a computer and on a phone. */
const GOAL_INSET = { wide: 38, phone: 22 } as const;

/** The running total over the city: from the left edge to now, the objective hung at the period's end. */
export function quayCityDrawing(
  totals: readonly number[],
  before: readonly number[] | null,
  width: number,
  shape: QuayShape,
  { slots, goal }: QuaySpan,
): QuayCityDrawing {
  const count = Math.max(1, slots, totals.length);
  const behind = (before ?? []).slice(0, totals.length);
  const last = totals.at(-1) ?? 0;
  const aim = goal !== null && goal > 0 ? goal : null;
  const ahead = aim !== null && last < aim;
  const top = Math.max(1, aim ?? 0, ...totals, ...behind) * (ahead ? 1 : 1.06);
  const xOf = (i: number): number => ((i + 1) / count) * width;
  const floor = shape.shore - CITY_FLOOR;
  let rise = shape.rise;
  if (width >= QUAY_PHONE) {
    // The highest step under the words: the whole curve lies lower rather than cross them.
    const under = [totals, behind].flatMap((values) =>
      values.filter((_, i) => xOf(i) < CITY_WORDS.width).map((value) => value / top),
    );
    const highest = Math.max(0, ...under);
    if (highest > 0) rise = Math.min(rise, (floor - CITY_WORDS.bottom) / highest);
  }
  const yOf = (value: number): number => floor - (Math.max(0, value) / top) * rise;
  const place = (values: readonly number[]): ChartPoint[] =>
    values.map((value, i) => ({ x: xOf(i), y: yOf(value) }));
  const points = place(totals);
  const start = { x: 0, y: floor };
  const passedAt = aim === null ? -1 : totals.findIndex((value) => value >= aim);
  return {
    points,
    now: [start, ...points],
    before: behind.some((value) => value > 0) ? [start, ...place(behind)] : [],
    goal: ahead ? { x: width - GOAL_INSET[width < QUAY_PHONE ? 'phone' : 'wide'], y: yOf(aim) } : null,
    passed: passedAt < 0 ? null : (points[passedAt] ?? null),
    lit: totals.some((value) => value > 0),
  };
}

export interface QuayDrawing {
  /** Each step read by the pointer, inside the box. */
  readonly points: readonly ChartPoint[];
  readonly line: string;
  readonly before: string | null;
  /** Something was sold: without it the line is the shore's own, grey and out. */
  readonly lit: boolean;
}

const past = (points: readonly ChartPoint[], width: number): ChartPoint[] => {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) return [];
  return [{ x: -PAST_EDGE, y: first.y }, ...points, { x: width + PAST_EDGE, y: last.y }];
};

/** The running totals drawn from edge to edge, the last one being now; `before` on the same steps and scale. */
export function quayDrawing(
  totals: readonly number[],
  before: readonly number[] | null,
  width: number,
  shape: QuayShape,
): QuayDrawing {
  const count = Math.max(1, totals.length);
  const behind = before === null ? [] : before.slice(0, count);
  const top = Math.max(1, ...totals, ...behind);
  const floor = shape.shore - ABOVE_WATER;
  // A lone first step stands at the right edge, risen from nothing: one point draws no line.
  const xOf = (i: number): number => (count === 1 ? width : (i / (count - 1)) * width);
  const place = (values: readonly number[]): ChartPoint[] =>
    values.map((value, i) => ({ x: xOf(i), y: floor - (Math.max(0, value) / top) * shape.rise }));
  const points = place(totals);
  const start = count === 1 ? [{ x: 0, y: floor }] : [];
  const lit = totals.some((value) => value > 0);
  return {
    points,
    line: linePath(
      past(
        lit
          ? [...start, ...points]
          : [
              { x: 0, y: shape.shore },
              { x: width, y: shape.shore },
            ],
        width,
      ),
    ),
    before:
      behind.length < 2 || behind.every((value) => value <= 0) ? null : linePath(past(place(behind), width)),
    lit,
  };
}

export interface QuayStreak {
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly weight: number;
  readonly light: number;
  readonly pale: boolean;
}

/** The glints on the water, always the same ones for a size: a picture that moves at each read would distract. */
export function quayStreaks(width: number, shape: QuayShape): QuayStreak[] {
  let seed = 99;
  const next = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const depth = shape.scene - shape.shore;
  return Array.from({ length: 26 }, () => {
    const x = next() * width;
    const down = 8 + Math.pow(next(), 1.5) * Math.max(0, depth - 10);
    return {
      x,
      y: shape.shore + down,
      length: 20 + (next() * 120 * down) / depth,
      weight: 0.7 + next() * 1.5,
      light: 0.08 + next() * 0.28,
      pale: next() > 0.5,
    };
  });
}
