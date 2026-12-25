/*
 * The river's geometry (Diffusion › Sources): lanes of people from where they come to where they end, each as wide as
 * it carries people, all on one scale. Pure: a wide screen reads it left to right, a phone top to bottom, by the same
 * two axes, `along` the way and `across` it.
 */

/**
 * `through` goes all the way; `in` pours into the hub and `out` leaves it (a channel, past which the lanes are mixed);
 * `lost` ends before the platform; `rest` joins at the end, from nowhere known.
 */
export type RiverKind = 'through' | 'in' | 'out' | 'lost' | 'rest';

export interface RiverFlow {
  readonly key: string;
  readonly kind: RiverKind;
  /** How many start; null when nobody counted them. */
  readonly start: number | null;
  /** How many go on from the start: into the hub (`in`), or out of sight (`lost`). */
  readonly onward: number | null;
  readonly middle: number;
  readonly end: number;
  /** Written over its first bar, on a wide page: « 1 sur 9 clique ». */
  readonly leak?: string | undefined;
}

export interface RiverPart {
  /** Before the platform, or on it. */
  readonly step: 'before' | 'after';
  readonly d: string;
  /** Wider than what is drawn, for the hand. */
  readonly hit: string;
  /** The line its people move along, and its width. */
  readonly motion: string;
  readonly motionWidth: number;
  /** Nobody counted those who start here: the width is a guess, drawn hatched. */
  readonly guessed: boolean;
}

export interface RiverBar {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PlacedFlow {
  readonly key: string;
  readonly across: number;
  readonly parts: readonly RiverPart[];
  readonly bars: readonly RiverBar[];
}

export interface PlacedRiver {
  readonly height: number;
  readonly flows: readonly PlacedFlow[];
  /** Where each column stands along the way. */
  readonly start: number;
  readonly middle: number;
  readonly end: number;
  readonly hub: {
    readonly across: number;
    readonly from: number;
    readonly to: number;
    /** No room for its note beside the lanes: its mark and its name only. */
    readonly tight: boolean;
  } | null;
}

const WIDE_BAND = 128;
const WIDE_SUM = 230;
const WIDE_SLOT = 48;
const WIDE_GAP = 8;
const NARROW_SLOT = 44;
/** The channel's box, wide enough for how many click through to it. */
const HUB_WIDTH = 176;
/** The same without the room: its mark over its name. */
const TIGHT_HUB_WIDTH = 72;
/** Where the lanes start, right of their names, and the least those names need. */
const WIDE_START = 172;
const LEAST_START = 124;
/** What a lane needs to bend, from its start to the channel or to the platform. */
const BEND = 40;
/** The line written over a bar, and its air. */
const LEAK_ROOM = 26;
/** What the counts and the money take past the last column. */
const RIGHT_OF_END = 280;
const NARROW_HEIGHT = 372;
const HIT = 20;
const BAR = 5;

const order: Readonly<Record<RiverKind, number>> = { through: 0, in: 1, out: 2, lost: 3, rest: 4 };

/** How many across the widest point of a lane. */
const widest = (flow: RiverFlow): number => Math.max(flow.start ?? 0, flow.middle, flow.end);

export function riverLayout(flows: readonly RiverFlow[], width: number, narrow: boolean): PlacedRiver {
  const placed = [...flows].sort((a, b) => order[a.kind] - order[b.kind]);
  const pours = placed.some((flow) => flow.kind === 'in');
  // What leaves the hub stands in the middle of what pours into it: a band of its own only without any.
  const banded = placed.filter((flow) => flow.kind !== 'out' || !pours);
  const most = Math.max(1, ...placed.map(widest));
  const sum = Math.max(1, ...[banded.reduce((total, flow) => total + widest(flow), 0)]);
  let slot = narrow ? NARROW_SLOT : WIDE_SLOT;
  let scale = narrow ? Math.min(60, width * 0.26) / most : Math.min(WIDE_BAND / most, WIDE_SUM / sum);
  const size = (count: number): number => (count > 0 ? Math.max(3, count * scale) : 0);
  const band = (flow: RiverFlow): number => Math.max(slot, size(widest(flow)));
  const total = (): number => banded.reduce((all, flow) => all + band(flow), 0);
  // A phone's width is what it is: the lanes narrow until they all fit.
  if (narrow)
    for (let i = 0; i < 40 && total() > width; i += 1) {
      slot *= 0.94;
      scale *= 0.94;
    }
  const across = new Map<string, number>();
  let at = narrow ? Math.max(0, (width - total()) / 2) : 6;
  for (const flow of banded) {
    const its = band(flow);
    // The words over a bar never lie on the lane above.
    if (!narrow && flow.leak !== undefined && at > 6)
      at += Math.max(0, LEAK_ROOM - WIDE_GAP - (its - size(widest(flow))) / 2);
    across.set(flow.key, at + its / 2);
    at += its + (narrow ? 0 : WIDE_GAP);
  }
  const incoming = placed.filter((flow) => flow.kind === 'in').map((flow) => across.get(flow.key) ?? 0);
  const outgoing = placed.filter((flow) => flow.kind === 'out');
  const middleOf = (values: readonly number[]): number =>
    values.reduce((all, one) => all + one, 0) / Math.max(1, values.length);
  const hubAcross = incoming.length > 0 ? middleOf(incoming) : (across.get(outgoing[0]?.key ?? '') ?? null);
  const hasHub = incoming.length + outgoing.length > 0 && hubAcross !== null;
  for (const flow of outgoing) across.set(flow.key, hubAcross ?? 0);

  const height = narrow ? NARROW_HEIGHT : Math.max(180, at);
  // The money stands right of the last column, and needs its room whatever the width.
  const end = Math.min(width * 0.725, width - RIGHT_OF_END);
  const middle = Math.min(width * 0.56, end - 132);
  // Short of room, the lanes start closer to their names; still short, the channel's box closes on its name. It never
  // stands on the names nor before the start.
  const roomy = Math.min(width * 0.33, middle - HUB_WIDTH - 12);
  const tight = !narrow && hasHub && roomy - BEND < LEAST_START;
  const start = Math.max(LEAST_START, Math.min(WIDE_START, (tight ? 0 : hasHub ? roomy : middle) - BEND));
  const hubFrom = tight ? (start + middle - TIGHT_HUB_WIDTH) / 2 : roomy;
  const columns = narrow
    ? { start: 50, hubFrom: 142, hubTo: 178, middle: 252, end: 344 }
    : {
        start,
        hubFrom,
        hubTo: hubFrom + (tight ? TIGHT_HUB_WIDTH : HUB_WIDTH),
        middle,
        end,
      };

  const point = (along: number, side: number): string =>
    narrow ? `${side.toFixed(1)} ${along.toFixed(1)}` : `${along.toFixed(1)} ${side.toFixed(1)}`;
  type End = readonly [along: number, across: number, size: number];
  const ribbon = ([a0, c0, h0]: End, [a1, c1, h1]: End): string => {
    const m = (a0 + a1) / 2;
    return [
      `M${point(a0, c0 - h0 / 2)}`,
      `C${point(m, c0 - h0 / 2)} ${point(m, c1 - h1 / 2)} ${point(a1, c1 - h1 / 2)}`,
      `L${point(a1, c1 + h1 / 2)}`,
      `C${point(m, c1 + h1 / 2)} ${point(m, c0 + h0 / 2)} ${point(a0, c0 + h0 / 2)}Z`,
    ].join('');
  };
  const line = ([a0, c0]: End, [a1, c1]: End): string => {
    const m = (a0 + a1) / 2;
    return `M${point(a0, c0)}C${point(m, c0)} ${point(m, c1)} ${point(a1, c1)}`;
  };
  const part = (step: RiverPart['step'], from: End, to: End, guessed = false): RiverPart => ({
    step,
    d: ribbon(from, to),
    hit: ribbon([from[0], from[1], Math.max(from[2], HIT)], [to[0], to[1], Math.max(to[2], HIT)]),
    motion: line(from, to),
    motionWidth: Math.max(2, Math.min(4, to[2] / 2)),
    guessed,
  });
  const bar = ([along, side, its]: End): RiverBar[] =>
    its <= 0
      ? []
      : [
          narrow
            ? { x: side - its / 2, y: along - BAR / 2, width: its, height: BAR }
            : { x: along - BAR / 2, y: side - its / 2, width: BAR, height: its },
        ];

  let poured = 0;
  const spread = narrow ? 14 : 18;
  const drawn = placed.map((flow): PlacedFlow => {
    const c = across.get(flow.key) ?? 0;
    const start: End = [columns.start, c, size(flow.start ?? 0)];
    const middle: End = [columns.middle, c, size(flow.middle)];
    const end: End = [columns.end, c, size(flow.end)];
    const place = (parts: readonly RiverPart[], bars: readonly End[]): PlacedFlow => ({
      key: flow.key,
      across: c,
      parts,
      bars: bars.flatMap(bar),
    });
    switch (flow.kind) {
      case 'through': {
        if (flow.start === null) {
          const guess: End = [columns.start, c, middle[2]];
          return place([part('before', guess, middle, true), part('after', middle, end)], [middle, end]);
        }
        if (widest(flow) === 0) return place([], []);
        return place([part('before', start, middle), part('after', middle, end)], [start, middle, end]);
      }
      case 'in': {
        const offset = (poured - (incoming.length - 1) / 2) * spread;
        poured += 1;
        if (flow.start === null || flow.start === 0) return place([], []);
        const hub: End = [columns.hubFrom, (hubAcross ?? c) + offset, size(flow.onward ?? 0)];
        return place([part('before', start, hub)], [start]);
      }
      case 'out': {
        const out: End = [columns.hubTo, c, middle[2]];
        return place([part('before', out, middle), part('after', middle, end)], [middle, end]);
      }
      case 'lost': {
        if (flow.start === null || flow.start === 0) return place([], []);
        const gone: End = [columns.middle - 30, c, size(flow.onward ?? 0)];
        return place([part('before', start, gone)], [start]);
      }
      case 'rest': {
        const from: End = [columns.middle + (columns.end - columns.middle) / 4, c, 0];
        return place([part('after', from, end, true)], [end]);
      }
    }
  });
  return {
    height,
    flows: drawn,
    start: columns.start,
    middle: columns.middle,
    end: columns.end,
    hub: hasHub ? { across: hubAcross, from: columns.hubFrom, to: columns.hubTo, tight } : null,
  };
}
