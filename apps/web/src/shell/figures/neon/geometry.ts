/*
 * The shapes of the brand's light (maquette « Enlacés », validée par Charles le 25/12): two tubes held in one circle,
 * the laurel they become once full, and the braid of a streak. Pure functions: `Neon.tsx` lights what they return.
 */

/** The ring's box: 200 units wide, its two tubes on a circle of radius 78 they cross four times, at the quarters. */
export const RING_BOX = 200;
const CENTRE = RING_BOX / 2;
const RADIUS = 78;
const SWAY = 8;
/** Points along a tube: enough for a smooth line at the largest size a screen draws. */
const STEPS = 128;

const num = (value: number): string => String(Math.round(value * 100) / 100);

interface Spot {
  readonly x: number;
  readonly y: number;
}

const line = (spots: readonly Spot[]): string =>
  spots.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${num(x)} ${num(y)}`).join('');

/** How much of the way each spot stands at, from 0 to 1, in length walked. */
function walked(spots: readonly Spot[]): readonly number[] {
  const at: number[] = [];
  let sum = 0;
  let from = spots[0];
  for (const spot of spots) {
    sum += from === undefined ? 0 : Math.hypot(spot.x - from.x, spot.y - from.y);
    at.push(sum);
    from = spot;
  }
  return at.map((length) => (sum === 0 ? 0 : length / sum));
}

const within = (share: number): number => (Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 0);

export interface Strand {
  readonly d: string;
  /** How much of its own length is lit when that share of the turn is done, from 0 to 1. */
  readonly reach: (share: number) => number;
}

/**
 * One of the two tubes, from the top, clockwise. They sway against each other, so the same share of the turn is not the
 * same share of their lengths: `reach` keeps their two ends face to face.
 */
function strand(side: 1 | -1): Strand {
  const spots = Array.from({ length: STEPS + 1 }, (_, i): Spot => {
    const turn = i / STEPS;
    const angle = (2 * turn - 0.5) * Math.PI;
    const radius = RADIUS + side * SWAY * Math.sin(4 * Math.PI * turn);
    return { x: CENTRE + radius * Math.cos(angle), y: CENTRE + radius * Math.sin(angle) };
  });
  const at = walked(spots);
  return {
    d: line(spots),
    reach: (share) => {
      const step = within(share) * STEPS;
      const low = Math.floor(step);
      const from = at[low] ?? 1;
      return from + ((at[low + 1] ?? from) - from) * (step - low);
    },
  };
}

export const RED_STRAND = strand(1);
export const ROSE_STRAND = strand(-1);

/** One leaf from its stem: where it holds, which way it points, how long it is. */
function leaf(x: number, y: number, angle: number, length: number): string {
  const spot = (along: number, across: number): string =>
    `${num(x + Math.cos(angle) * length * along - Math.sin(angle) * length * across)} ${num(
      y + Math.sin(angle) * length * along + Math.cos(angle) * length * across,
    )}`;
  const fat = 0.24;
  return `M${spot(0, 0)}C${spot(0.25, fat)} ${spot(0.7, fat)} ${spot(1, 0)}C${spot(0.7, -fat)} ${spot(0.25, -fat)} ${spot(0, 0)}Z`;
}

/** The logo's laurel on the ring's own circle: one path a row of leaves, left and right, from the foot up. */
function laurel(rows: number): readonly string[] {
  const [first, last] = [9, 160];
  const span = (last - first) / rows;
  const rad = Math.PI / 180;
  return Array.from({ length: rows }, (_, row) =>
    [-1, 1]
      .map((side) => {
        const on = (degrees: number): Spot & { readonly angle: number } => {
          const angle = Math.PI / 2 - side * degrees * rad;
          return { x: CENTRE + RADIUS * Math.cos(angle), y: CENTRE + RADIUS * Math.sin(angle), angle };
        };
        const from = on(first + row * span);
        const to = on(first + (row + 0.86) * span);
        const ahead = to.angle - (side * Math.PI) / 2;
        const length = 25 * (1 - 0.3 * (row / rows));
        const sweep = side > 0 ? 0 : 1;
        return `M${num(from.x)} ${num(from.y)}A${num(RADIUS)} ${num(RADIUS)} 0 0 ${num(sweep)} ${num(to.x)} ${num(to.y)}${leaf(to.x, to.y, ahead + side * 0.5, length)}${leaf(to.x, to.y, ahead - side * 0.5, length * 0.82)}`;
      })
      .join(''),
  );
}

export const LAUREL = laurel(9);

/** The braid's box, its medal aside. */
export const BRAID = { width: 248, height: 64 } as const;

export interface Link {
  readonly red: string;
  readonly rose: string;
}

/**
 * A streak's links, left to right: each a little wider and rounder than the one before, up to the medal. The rose sways
 * half as much as the red, so that the braid never reads as a double helix.
 */
export function braid(count: number): readonly Link[] {
  if (count < 1) return [];
  const pad = 5;
  const growth = (i: number): number => 1 + (count > 1 ? i / (count - 1) : 0);
  const total = Array.from({ length: count }, (_, i) => growth(i)).reduce((sum, one) => sum + one, 0);
  const unit = (BRAID.width - 2 * pad) / total;
  let from = pad;
  return Array.from({ length: count }, (_, i) => {
    const width = growth(i) * unit;
    const sway = Math.min(6 + (count > 1 ? i / (count - 1) : 1) * 17, width * 0.6);
    const start = from;
    from += width;
    const side = i % 2 === 0 ? 1 : -1;
    const tube = (height: number): string =>
      line(
        Array.from({ length: 25 }, (_step, j) => {
          const along = j / 24;
          return {
            x: start + width * along,
            y: BRAID.height / 2 + height * Math.sin(Math.PI * along ** 1.12),
          };
        }),
      );
    return { red: tube(side * sway), rose: tube((-side * sway) / 2) };
  });
}
