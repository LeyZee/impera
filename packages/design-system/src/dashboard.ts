/**
 * Geometry for the dashboard pieces (docs/design/README.md, « Dashboard »): the share ring, the funnel and the
 * floating tip. Pure functions: the screen writes what they return into the SVG or the CSS variables, the
 * classes animate it. They know nothing about sales or fans, only numbers.
 */

/** `stroke-dasharray` of `.nv-ring__value` for a share between 0 and 1 of a circle of `radius`. */
export function ringDash(share: number, radius: number): string {
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  return `${String(round(clamped * circumference))} ${String(round(circumference))}`;
}

export interface DonutArc {
  /** `--_dash` of a `.nv-donut__arc` on a circle of the radius given. */
  readonly dash: string;
  /** Its `stroke-dashoffset`: where it starts, clockwise from the top once the ring is turned by −90°. */
  readonly offset: number;
  /** What the pointer meets: the arc and half the gap on each side, so the slices share the whole ring. */
  readonly hit: { readonly dash: string; readonly offset: number };
}

/**
 * One arc of a `.nv-donut` per value, in order, a small gap between two arcs; a value alone takes the whole ring.
 * The values are amounts or shares, whatever adds up to the whole; a negative one counts for nothing. Beside others,
 * a value never draws less than `least`: a tiny share stays seen and touched, and the larger ones make room for it.
 */
export function donutArcs(values: readonly number[], radius: number, gap = 2, least = 0): DonutArc[] {
  const circumference = 2 * Math.PI * radius;
  const beside = values.filter((value) => value > 0).length > 1;
  const between = beside ? gap : 0;
  let start = 0;
  return slots(values, circumference, beside ? gap + least : 0).map((length) => {
    const arc = {
      dash: `${String(round(Math.max(0, length - between)))} ${String(round(circumference))}`,
      offset: start === 0 ? 0 : round(-start),
      hit: {
        dash: `${String(round(length))} ${String(round(circumference - length))}`,
        offset: start === 0 && between === 0 ? 0 : round(between / 2 - start),
      },
    };
    start += length;
    return arc;
  });
}

/** The length each value takes on the ring, gap included: its share, never under `floor` while the ring has room. */
function slots(values: readonly number[], circumference: number, floor: number): number[] {
  const counted = values.map((value) => Math.max(0, value));
  const least = Math.min(floor, circumference / Math.max(1, counted.filter((value) => value > 0).length));
  const small = new Set<number>();
  for (;;) {
    const room = circumference - small.size * least;
    const rest = counted.reduce((sum, value, i) => (small.has(i) ? sum : sum + value), 0);
    const lengthOf = (value: number, i: number): number =>
      small.has(i) ? least : rest > 0 ? (value / rest) * room : 0;
    const lengths = counted.map(lengthOf);
    const short = counted.flatMap((value, i) => (value > 0 && (lengths[i] ?? 0) < least - 1e-9 ? [i] : []));
    if (short.length === 0) return lengths;
    for (const i of short) small.add(i);
  }
}

export interface FunnelStep {
  readonly count: number;
  /** Bar width in % of the largest step, the first one or not (`--nv-w` of `.nv-funnel__track`). */
  readonly width: number;
  /**
   * % of the step before that made it here, rounded; `null` for the first step, and for a step that holds more
   * than the one before: the two counts are then not the same fans, so no rate is said (never « 1 500 % »).
   */
  readonly rate: number | null;
  /** Change of `rate` against the previous period, in points; `null` when there is nothing to compare. */
  readonly delta: number | null;
}

export interface Funnel {
  readonly steps: readonly FunnelStep[];
  /** The step whose rate dropped the most (`.nv-funnel__step--break`), `null` when none dropped. */
  readonly breakIndex: number | null;
}

/**
 * Turns the head counts of each step into widths, pass rates and their change. `previous` holds the counts of
 * the period before, same steps, same order; without it no delta and no break.
 */
export function funnelSteps(counts: readonly number[], previous?: readonly number[]): Funnel {
  // The largest step is the full bar: a step may hold more than the first (other fans), and 11, 20 and 81 must not
  // read as three equal bars (audit des dashboards, 21/12).
  const largest = Math.max(0, ...counts);
  const steps = counts.map((count, i): FunnelStep => {
    const rate = i === 0 ? null : passRate(counts, i);
    const before = previous === undefined || i === 0 ? null : passRate(previous, i);
    return {
      count,
      width: largest > 0 ? round((count / largest) * 100) : 0,
      rate,
      delta: rate === null || before === null ? null : rate - before,
    };
  });
  let breakIndex: number | null = null;
  let worst = 0;
  steps.forEach((step, i) => {
    if (step.delta !== null && step.delta < worst) {
      worst = step.delta;
      breakIndex = i;
    }
  });
  return { steps, breakIndex };
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Where a floating `.nv-tip` goes for a pointer at (`x`, `y`): below right of it, flipped to the other side
 * when it would leave the viewport, never closer than `pad` to an edge.
 */
export function tipPlacement(
  pointer: { readonly x: number; readonly y: number },
  tip: Size,
  viewport: Size,
  { offset = 14, pad = 12 }: { offset?: number; pad?: number } = {},
): { left: number; top: number } {
  let left = pointer.x + offset;
  let top = pointer.y + offset;
  if (left + tip.width > viewport.width - pad) left = pointer.x - tip.width - offset;
  if (top + tip.height > viewport.height - pad) top = pointer.y - tip.height - offset;
  return { left: Math.max(pad, left), top: Math.max(pad, top) };
}

function passRate(counts: readonly number[], i: number): number | null {
  const before = counts[i - 1];
  const here = counts[i];
  if (before === undefined || here === undefined) return null;
  if (here > before) return null;
  return before > 0 ? Math.round((here / before) * 100) : 0;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
