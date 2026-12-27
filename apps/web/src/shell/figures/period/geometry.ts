/*
 * The period's chart (maquette « façon Reveal », Charles 24/12/2026): this period, where it goes at this pace and the
 * whole of the one before in one frame, as running totals or step by step. Pure: numbers in, places in pixels out.
 */

/** A step nothing is known of (before the register, not read yet), never a zero. */
export type StepValue = number | null;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface PeriodFigures {
  /** Running totals, or each step on its own. */
  readonly mode: 'total' | 'step';
  /** The steps of the whole period, those to come included. */
  readonly slots: number;
  readonly now: readonly StepValue[];
  /** The period so far, exactly: its steps may round apart from it. */
  readonly total: number;
  /** The whole of the period compared; null when there is none to compare with. */
  readonly before: readonly StepValue[] | null;
  /** Where the total ends at this pace. */
  readonly projected: number | null;
  readonly goal: number | null;
  /** A step's average, drawn across when it reads step by step. */
  readonly average: number | null;
  /** The smallest step between two lines of the scale: one sale, one euro. */
  readonly unit: number;
}

export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly narrow: boolean;
}

export interface EndLabel {
  readonly end: 'projected' | 'before';
  readonly y: number;
  /** Under its line, where the other name leaves no room over it. */
  readonly under: boolean;
}

export interface PeriodDrawing {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly floor: number;
  readonly step: number;
  /** The steps drawn: the longer of the two periods. */
  readonly count: number;
  readonly x: (index: number) => number;
  readonly y: (value: number) => number;
  readonly scale: readonly number[];
  /** Up to now, from the frame's corner. */
  readonly now: readonly Point[];
  readonly before: readonly Point[];
  readonly projection: readonly [Point, Point] | null;
  /** Where the projection meets the objective. */
  readonly crossing: Point | null;
  readonly labels: readonly EndLabel[];
}

const ROOM = {
  wide: { left: 78, right: 28 },
  narrow: { left: 52, right: 16 },
} as const;

/** The gap between two lines of a scale that holds `top` in four at most, round, never under `unit`. */
export function scaleStep(top: number, unit: number): number {
  const ten = 10 ** (Math.floor(Math.log10(Math.max(top, 1))) - 1);
  const found = [1, 2, 2.5, 5, 10, 20, 25, 50].map((one) => one * ten).find((one) => top / one <= 4);
  return Math.max(unit, found ?? top);
}

/** Running totals of steps; one nothing is known of adds nothing. */
export function runningTotals(steps: readonly StepValue[]): number[] {
  let sum = 0;
  return steps.map((one) => (sum += one ?? 0));
}

export const linePath = (points: readonly Point[]): string =>
  points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** The lowest place a line reaches from `from` to its end, where a name would stand. */
function lowestFrom(points: readonly Point[], from: number): number {
  const at = points.findIndex((one) => one.x >= from);
  const after = points[at];
  const previous = points[at - 1];
  if (after === undefined) return 0;
  const entry =
    previous === undefined
      ? after.y
      : previous.y + ((after.y - previous.y) * (from - previous.x)) / (after.x - previous.x);
  return Math.max(entry, ...points.slice(at).map((one) => one.y));
}

/**
 * Two names that would fall on each other: the higher line's, sent under it by the objective, meets the other line or
 * its name. Both then stand under the two lines, the lower line's first when it runs through the place taken.
 */
function stacked(
  labels: EndLabel[],
  lower: readonly Point[],
  { from, floor, narrow }: { readonly from: number; readonly floor: number; readonly narrow: boolean },
): EndLabel[] {
  const [first, second] = labels;
  const end = lower.at(-1);
  if (first === undefined || second === undefined || end === undefined || !first.under) return labels;
  const gap = narrow ? 34 : 20;
  const lowest = lowestFrom(lower, from);
  const crossed = end.y < first.y + (narrow ? 20 : 6) && lowest > first.y - 16;
  if (!crossed && second.y >= first.y + gap) return labels;
  const [one, two] = crossed ? [second, first] : [first, second];
  const y = Math.min(floor - 6 - gap - (narrow ? 15 : 0), crossed ? lowest + 21 : first.y);
  return [
    { ...one, y, under: true },
    { ...two, y: y + gap, under: true },
  ];
}

/** The names stand at their lines' ends: the higher one over its end, the lower one where nothing passes. */
function endLabels(input: {
  readonly lines: readonly { readonly end: EndLabel['end']; readonly points: readonly Point[] }[];
  readonly goalY: number | null;
  readonly right: number;
  readonly floor: number;
  readonly narrow: boolean;
}): EndLabel[] {
  const { goalY, right, floor, narrow } = input;
  const from = right - (narrow ? 66 : 150);
  const ends = input.lines
    .map((line) => ({ ...line, y: line.points.at(-1)?.y ?? 0 }))
    .toSorted((a, b) => a.y - b.y);
  const onGoal = (y: number): boolean => goalY !== null && goalY > y - 19 && goalY < y + 6;
  const labels: EndLabel[] = [];
  let last = -99;
  ends.forEach((one, i) => {
    const over = one.y - 11;
    const first = ends[0];
    const crowded =
      i > 0 &&
      first !== undefined &&
      (over - 14 < last + 6 || over - 14 < lowestFrom(first.points, from) + 8);
    let y = over;
    let under = false;
    if (crowded || onGoal(over)) {
      if (i === 0 && ends.length > 1 && goalY !== null && one.y - goalY >= 17) y = one.y - 7;
      else {
        y = Math.min(floor - 6, Math.max(lowestFrom(one.points, from), one.y) + 21);
        under = true;
      }
    }
    // A phone writes a name under its amount: the next one stands clear of both.
    last = narrow && under ? y + 15 : y;
    labels.push({ end: one.end, y, under });
  });
  return stacked(labels, ends[1]?.points ?? [], { from, floor, narrow });
}

export function periodDrawing(figures: PeriodFigures, frame: Frame): PeriodDrawing {
  const { mode, slots, total, projected, goal } = figures;
  const before = figures.before ?? [];
  const byStep = mode === 'step';
  const count = Math.max(1, slots, before.length);
  const room = ROOM[frame.narrow ? 'narrow' : 'wide'];
  const left = room.left;
  const right = Math.max(left + 1, frame.width - room.right);
  const top = byStep ? 46 : 34;
  const floor = Math.max(top + 1, frame.height - 34);
  const step = (right - left) / count;
  const nowTotals = runningTotals(figures.now).map((one, i, all) => (i === all.length - 1 ? total : one));
  const beforeTotals = runningTotals(before);
  const highest = Math.max(
    figures.unit,
    ...(byStep
      ? [...figures.now, ...before].map((one) => one ?? 0)
      : [...nowTotals, ...beforeTotals, goal ?? 0, projected ?? 0]),
  );
  const x = (index: number): number => left + (index + (byStep ? 0.5 : 1)) * step;
  const y = (value: number): number => floor - (Math.max(0, value) / highest) * (floor - top);
  const goalY = byStep || goal === null ? null : y(goal);
  const every = scaleStep(highest, figures.unit);
  const scale: number[] = [];
  for (let value = 0; value <= highest; value += every)
    if (goalY === null || Math.abs(y(value) - goalY) > 16) scale.push(value);
  const base = { left, right, top, floor, step, count, x, y, scale };
  if (byStep) return { ...base, now: [], before: [], projection: null, crossing: null, labels: [] };

  const corner = { x: left, y: floor };
  const line = (totals: readonly number[]): Point[] =>
    totals.length === 0 ? [] : [corner, ...totals.map((value, i) => ({ x: x(i), y: y(value) }))];
  const now = line(nowTotals);
  const compared = line(beforeTotals);
  const end = now.at(-1);
  const projection: readonly [Point, Point] | null =
    projected === null || end === undefined ? null : [end, { x: x(slots - 1), y: y(projected) }];
  const ahead = goal !== null && projected !== null && total < goal && projected >= goal;
  return {
    ...base,
    now,
    before: compared,
    projection,
    crossing:
      !ahead || projection === null
        ? null
        : {
            x: projection[0].x + ((goal - total) / (projected - total)) * (projection[1].x - projection[0].x),
            y: y(goal),
          },
    labels: endLabels({
      lines: [
        ...(compared.length === 0 ? [] : [{ end: 'before' as const, points: compared }]),
        ...(projection === null ? [] : [{ end: 'projected' as const, points: projection }]),
      ],
      goalY,
      right,
      floor,
      narrow: frame.narrow,
    }),
  };
}

/** A column with its two upper corners rounded, standing on the floor; empty when there is nothing to stand. */
export function columnPath(x: number, width: number, top: number, floor: number): string {
  const height = floor - top;
  if (height <= 0) return '';
  const r = Math.min(3.5, height, width / 2);
  const n = (value: number): string => value.toFixed(1);
  return `M${n(x - width / 2)} ${n(floor)}v${n(-(height - r))}q0 ${n(-r)} ${n(r)} ${n(-r)}h${n(width - 2 * r)}q${n(r)} 0 ${n(r)} ${n(r)}v${n(height - r)}z`;
}

export interface SmallDrawing {
  readonly now: readonly { readonly index: number; readonly x: number; readonly y: number }[];
  readonly before: readonly Point[];
}

/** A card's small curve: its own scale from its lowest to its highest, a step nothing is known of passed over. */
export function smallDrawing(
  now: readonly StepValue[],
  before: readonly StepValue[],
  frame: { readonly width: number; readonly height: number; readonly pad: number },
): SmallDrawing {
  const known = [...now, ...before].filter((one) => one !== null);
  const high = Math.max(...known, 0);
  const low = known.length === 0 ? 0 : Math.min(...known);
  const span = Math.max(1, now.length - 1, before.length - 1);
  const place = (steps: readonly StepValue[]) =>
    steps.flatMap((value, index) =>
      value === null
        ? []
        : [
            {
              index,
              x: frame.pad + (index / span) * Math.max(1, frame.width - 2 * frame.pad - 4),
              y: frame.height - 16 - ((value - low) / (high - low || 1)) * (frame.height - 28),
            },
          ],
    );
  return { now: place(now), before: place(before) };
}
