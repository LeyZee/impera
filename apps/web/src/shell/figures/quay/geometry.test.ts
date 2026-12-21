import { describe, expect, it } from 'vitest';

import { QUAY_SHAPES, quayDrawing, quayStreaks } from './geometry';

const shape = QUAY_SHAPES.wide;

describe('quayDrawing', () => {
  it('runs from edge to edge, the highest total at the top of the rise, never on the water', () => {
    const { points, lit, before } = quayDrawing([0, 50, 100], [0, 20, 80, 400], 800, shape);
    expect(lit).toBe(true);
    expect(points.map((point) => point.x)).toEqual([0, 400, 800]);
    expect(points[2]?.y).toBe(shape.shore - 8 - shape.rise);
    expect(points[0]?.y).toBeLessThan(shape.shore);
    // The period compared stops where this one does: its later days do not flatten the curve.
    expect(before).not.toBeNull();
  });

  it('lies out on the water when nothing was sold, with nothing behind', () => {
    const { lit, before, line } = quayDrawing([0, 0], [0, 0], 800, shape);
    expect(lit).toBe(false);
    expect(before).toBeNull();
    expect(line).toContain(String(shape.shore - 8));
  });

  it('draws a lone first day as a rise, its point at now', () => {
    const { points, line } = quayDrawing([40], null, 800, shape);
    expect(points).toEqual([{ x: 800, y: shape.shore - 8 - shape.rise }]);
    expect(line.startsWith('M-60')).toBe(true);
  });

  it('keeps every shape’s curve under its words and above its water', () => {
    for (const one of Object.values(QUAY_SHAPES)) {
      expect(one.rise).toBeLessThan(one.shore - 100);
      expect(one.shore).toBeLessThan(one.scene);
    }
  });
});

describe('quayStreaks', () => {
  it('gives the same water at every read, all of it under the shore', () => {
    const streaks = quayStreaks(800, shape);
    expect(quayStreaks(800, shape)).toEqual(streaks);
    expect(streaks.every((one) => one.y > shape.shore && one.y < shape.scene)).toBe(true);
  });
});
