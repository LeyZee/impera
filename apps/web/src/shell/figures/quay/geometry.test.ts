import { describe, expect, it } from 'vitest';

import { lyahWindowAt } from './city';
import { QUAY_CITIES, QUAY_SHAPES, quayCityDrawing, quayDrawing, quayStreaks } from './geometry';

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

  it('lies out on the shore when nothing was sold, with nothing behind', () => {
    const { lit, before, line } = quayDrawing([0, 0], [0, 0], 800, shape);
    expect(lit).toBe(false);
    expect(line).toContain(String(shape.shore));
    expect(before).toBeNull();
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

describe('quayCityDrawing (« ok maquette », 23/12)', () => {
  const city = QUAY_CITIES.wide;

  it('stops the curve at now and hangs the objective at the period’s end', () => {
    const { now, points, goal, passed } = quayCityDrawing([10, 20, 30], null, 900, city, {
      slots: 30,
      goal: 100,
    });
    expect(now[0]?.x).toBe(0);
    expect(points.at(-1)?.x).toBe(90);
    expect(goal?.x).toBeGreaterThan(800);
    expect(goal?.y).toBe(city.shore - 26 - city.rise);
    expect(passed).toBeNull();
  });

  it('marks the step that passed the objective, and hangs none ahead any more', () => {
    const { goal, passed, points } = quayCityDrawing([50, 120, 150], null, 900, city, {
      slots: 3,
      goal: 100,
    });
    expect(goal).toBeNull();
    expect(passed).toEqual(points[1]);
  });

  it('never climbs into the figure’s corner, whatever the month did', () => {
    const { points } = quayCityDrawing([95, 96, 97, 98], [100, 100, 100, 100], 1100, city, {
      slots: 30,
      goal: 100,
    });
    for (const point of points) if (point.x < 380) expect(point.y).toBeGreaterThanOrEqual(196);
  });

  it('lights nothing before the first sale', () => {
    expect(quayCityDrawing([0, 0], null, 900, city, { slots: 30, goal: null })).toMatchObject({
      lit: false,
      before: [],
      goal: null,
    });
  });
});

describe('Lyah’s window', () => {
  it('stands whole in the picture at every width, on the quay’s right side', () => {
    for (let width = 320; width <= 1600; width += 40) {
      const left = lyahWindowAt(width);
      expect(left).toBeGreaterThan(width * 0.6);
      expect(left + 25).toBeLessThanOrEqual(width);
    }
  });
});
