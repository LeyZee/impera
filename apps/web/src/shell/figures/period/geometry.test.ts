import { describe, expect, it } from 'vitest';

import {
  columnPath,
  periodDrawing,
  runningTotals,
  scaleStep,
  smallDrawing,
  type PeriodFigures,
} from './geometry';

/* Invented figures (CLAUDE.md § 8 bis). */
const FRAME = { width: 900, height: 360, narrow: false };
const figures = (patch: Partial<PeriodFigures> = {}): PeriodFigures => ({
  mode: 'total',
  slots: 30,
  now: Array.from({ length: 10 }, () => 2_000),
  total: 20_000,
  before: Array.from({ length: 31 }, () => 1_000),
  projected: 60_000,
  goal: 50_000,
  average: 2_000,
  unit: 100,
  ...patch,
});

describe('the period’s chart (maquette du 24/12)', () => {
  it('stops the curve at now and draws the whole of the period before, whichever is longer', () => {
    const drawing = periodDrawing(figures(), FRAME);
    expect(drawing.count).toBe(31);
    expect([drawing.now.length, drawing.before.length]).toEqual([11, 32]);
    expect(drawing.now[0]).toEqual({ x: drawing.left, y: drawing.floor });
    expect(drawing.before.at(-1)?.x).toBeCloseTo(drawing.right);
    // The projection is the highest: it ends at the frame's top, on the last day of its own month.
    expect(drawing.projection?.[1].y).toBeCloseTo(drawing.top);
    expect(drawing.projection?.[1].x).toBeCloseTo(drawing.x(29));
  });

  it('rings the place where the pace meets the objective, and only ahead', () => {
    const drawing = periodDrawing(figures(), FRAME);
    expect(drawing.crossing?.y).toBeCloseTo(drawing.y(50_000));
    expect(drawing.crossing?.x).toBeCloseTo(drawing.x(24));
    expect(periodDrawing(figures({ goal: 15_000 }), FRAME).crossing).toBeNull();
    expect(periodDrawing(figures({ goal: 90_000 }), FRAME).crossing).toBeNull();
  });

  it('keeps the names at the lines’ ends apart from each other and from the objective', () => {
    for (const projected of [20_500, 30_000, 32_000, 48_000, 51_000, 60_000]) {
      const drawing = periodDrawing(figures({ projected }), FRAME);
      const [a, b] = drawing.labels;
      if (a === undefined || b === undefined) throw new Error('two names');
      expect(Math.abs(a.y - b.y), String(projected)).toBeGreaterThanOrEqual(14);
      expect(Math.max(a.y, b.y)).toBeLessThan(drawing.floor);
    }
  });

  it('stacks two names the objective sends under their lines, clear of each other and of the lines', () => {
    const gap = { wide: 20, narrow: 34 };
    for (const narrow of [false, true])
      for (const projected of [22_000, 24_000, 28_000, 30_900, 31_500]) {
        const drawing = periodDrawing(figures({ projected, goal: 32_500 }), {
          width: narrow ? 390 : 900,
          height: narrow ? 212 : 360,
          narrow,
        });
        const [a, b] = drawing.labels;
        if (a === undefined || b === undefined) throw new Error('two names');
        const both = a.under && b.under;
        expect(b.y - a.y, `${String(projected)} ${String(narrow)}`).toBeGreaterThanOrEqual(
          both ? gap[narrow ? 'narrow' : 'wide'] - 1 : 14,
        );
        expect(b.y).toBeLessThan(drawing.floor);
      }
  });

  it('reads step by step without a line, a projection nor a name', () => {
    const drawing = periodDrawing(figures({ mode: 'step' }), FRAME);
    expect(drawing).toMatchObject({ now: [], before: [], projection: null, labels: [] });
    // The highest day fills the frame.
    expect(drawing.y(2_000)).toBeCloseTo(drawing.top);
  });

  it('stands with nothing sold, nothing compared', () => {
    const drawing = periodDrawing(
      figures({ now: [0, 0], total: 0, before: null, projected: null, goal: null }),
      FRAME,
    );
    expect(drawing.now.every((point) => point.y === drawing.floor)).toBe(true);
    expect(drawing.labels).toEqual([]);
  });

  it('writes a round scale of four lines at most, never under one unit', () => {
    expect(scaleStep(320_000, 100)).toBe(100_000);
    expect(scaleStep(3, 1)).toBe(1);
    for (const top of [100, 730, 1_999, 26_000, 88_123])
      expect(top / scaleStep(top, 1)).toBeLessThanOrEqual(4);
  });

  it('adds nothing for a step nothing is known of', () => {
    expect(runningTotals([null, 5, null, 2])).toEqual([0, 5, 5, 7]);
    expect(columnPath(10, 8, 50, 50)).toBe('');
  });

  it('draws a card’s curve over the days known, on their own places', () => {
    const drawing = smallDrawing([1, null, 3], [2, 2, 2], { width: 204, height: 72, pad: 0 });
    expect(drawing.now.map(({ index, x }) => [index, x])).toEqual([
      [0, 0],
      [2, 200],
    ]);
    expect(drawing.before).toHaveLength(3);
  });
});
