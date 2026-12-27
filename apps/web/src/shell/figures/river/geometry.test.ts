import { describe, expect, it } from 'vitest';

import { riverLayout, type RiverFlow } from './geometry';

const flow = (key: string, kind: RiverFlow['kind'], counts: Partial<RiverFlow> = {}): RiverFlow => ({
  key,
  kind,
  start: 100,
  onward: null,
  middle: 50,
  end: 10,
  ...counts,
});

const FLOWS = [
  flow('rest', 'rest', { start: null, middle: 0, end: 30 }),
  flow('bio', 'through', { start: 400, middle: 200, end: 50 }),
  flow('x', 'in', { onward: 10, middle: 0, end: 0 }),
  flow('threads', 'in', { start: 50, onward: 5, middle: 0, end: 0 }),
  flow('telegram', 'out', { start: null, middle: 60, end: 20 }),
];

const placed = (narrow = false, width = narrow ? 230 : 1000) => riverLayout(FLOWS, width, narrow);
const one = (river: ReturnType<typeof riverLayout>, key: string) => {
  const found = river.flows.find((its) => its.key === key);
  if (found === undefined) throw new Error(`no flow ${key}`);
  return found;
};

describe('riverLayout', () => {
  it('draws every lane on one scale: twice the people, twice the width', () => {
    const [start, middle, end] = one(placed(), 'bio').bars;
    expect(start?.height).toBeCloseTo((middle?.height ?? 0) * 2);
    expect(middle?.height).toBeCloseTo((end?.height ?? 0) * 4);
    expect(one(placed(), 'telegram').bars[0]?.height).toBeCloseTo((start?.height ?? 0) * 0.15);
  });

  it('sets what leaves the hub in the middle of what pours into it', () => {
    const river = placed();
    expect(river.hub?.across).toBeCloseTo((one(river, 'x').across + one(river, 'threads').across) / 2);
    expect(one(river, 'telegram').across).toBe(river.hub?.across);
  });

  it('keeps the lanes apart, those without a trace last', () => {
    const river = placed();
    const at = ['bio', 'x', 'threads', 'rest'].map((key) => one(river, key).across);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[2]! - at[1]!).toBeGreaterThanOrEqual(48);
    expect(river.height).toBeGreaterThan(at[3]!);
  });

  it('fits a phone, however many lanes there are', () => {
    const many = Array.from({ length: 9 }, (_, i) => flow(String(i), 'through', { start: 300 }));
    const river = riverLayout(many, 200, true);
    for (const { bars } of river.flows)
      for (const bar of bars) {
        expect(bar.x).toBeGreaterThanOrEqual(-0.5);
        expect(bar.x + bar.width).toBeLessThanOrEqual(200.5);
      }
  });

  it('says a start nobody counted is a guess, and draws nothing where nobody came', () => {
    const river = riverLayout(
      [flow('direct', 'through', { start: null }), flow('quiet', 'through', { start: 0, middle: 0, end: 0 })],
      1000,
      false,
    );
    expect(one(river, 'direct').parts[0]?.guessed).toBe(true);
    expect(one(river, 'quiet').parts).toEqual([]);
  });

  it('gives the channel a band of its own when nothing is known to pour into it', () => {
    const river = riverLayout(
      [flow('bio', 'through'), flow('telegram', 'out', { start: null })],
      1000,
      false,
    );
    expect(river.hub?.across).toBeGreaterThan(one(river, 'bio').across);
  });

  it('keeps the words over a bar off the lane above', () => {
    const [first] = FLOWS;
    if (first === undefined) throw new Error('no flow');
    const wide = { ...first, key: 'wide', kind: 'through' as const, start: 1000, middle: 500, end: 100 };
    const lanes = [wide, { ...wide, key: 'next', leak: '1 sur 9 clique' }];
    const [above, next] = riverLayout(lanes, 1000, false).flows.map((flow) => flow.bars[0]);
    if (above === undefined || next === undefined) throw new Error('no bar');
    expect(next.y - 22).toBeGreaterThanOrEqual(above.y + above.height);
  });

  it('never sets the channel over the names nor over where the lanes start', () => {
    for (let width = 650; width <= 1200; width += 20) {
      const { hub, start, middle } = riverLayout(FLOWS, width, false);
      if (hub === null) throw new Error('no hub');
      expect(start).toBeGreaterThanOrEqual(124);
      expect(hub.from - start).toBeGreaterThanOrEqual(18);
      expect(middle - hub.to).toBeGreaterThanOrEqual(11.9);
      expect(hub.tight).toBe(width < 764);
    }
  });

  it('leaves the money its room on a small screen', () => {
    for (const width of [820, 860, 1000, 1140]) {
      const { hub, middle, end } = riverLayout(FLOWS, width, false);
      expect(width - end).toBeGreaterThanOrEqual(260);
      expect(hub === null || hub.to < middle).toBe(true);
    }
  });
});
