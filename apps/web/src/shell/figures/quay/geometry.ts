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

/** Under the water: the axis's own row. */
export const QUAY_FOOT = 40;

/** The same scene in a taller card: sky, curve and water grow together. */
export function stretched(shape: QuayShape, height: number): QuayShape {
  const more = Math.max(0, height - QUAY_FOOT - shape.scene);
  if (more === 0) return shape;
  const sky = Math.round(more * 0.75);
  return { scene: shape.scene + more, shore: shape.shore + sky, rise: shape.rise + Math.round(sky * 0.7) };
}

/** Under this width the hero takes its phone's proportions. */
export const QUAY_PHONE = 560;

/** The curve never touches the water, so that its light and its reflection stay two things. */
const ABOVE_WATER = 8;
/** How far the light runs past both edges: the tube has no visible end. */
const PAST_EDGE = 60;

export interface QuayDrawing {
  /** Each step read by the pointer, inside the box. */
  readonly points: readonly ChartPoint[];
  readonly line: string;
  readonly before: string | null;
  /** Something was sold: without it the line lies on the water, grey and out. */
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
