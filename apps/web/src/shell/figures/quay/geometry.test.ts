import { describe, expect, it } from 'vitest';

import { QUAY_SHAPES, QUAY_SPANS, quayDrawing } from './geometry';

const shape = QUAY_SHAPES.wide;
const floor = shape.scene - 32;

describe('quayDrawing', () => {
  it('runs from edge to edge, the highest total at the top of the rise', () => {
    const { points, lit, before, end, area } = quayDrawing([0, 50, 100], [0, 20, 80, 400], 800, shape);
    expect(lit).toBe(true);
    expect(points.map((point) => point.x)).toEqual([0, 400, 800]);
    expect(points[2]?.y).toBe(floor - shape.rise);
    expect(points[0]?.y).toBe(floor);
    // The period compared stops where this one does: its later days do not flatten the curve.
    expect(before).not.toBeNull();
    expect(end).toBeNull();
    expect(area?.endsWith('Z')).toBe(true);
  });

  it('lies out, flat, when nothing was sold, with nothing behind and no light under it', () => {
    const { lit, before, line, area, scene } = quayDrawing([0, 0], [0, 0], 800, shape);
    expect(lit).toBe(false);
    // A lower picture: nothing climbs in it.
    expect(scene).toBeLessThan(shape.scene * 0.75);
    expect(line).toContain(String(scene - 32));
    expect(before).toBeNull();
    expect(area).toBeNull();
  });

  it('keeps its height while nothing is sold yet but the period before is drawn', () => {
    expect(quayDrawing([0, 0], [10, 20], 800, shape).scene).toBe(shape.scene);
  });

  it('draws a lone first day as a rise, its point at now', () => {
    const { points, line } = quayDrawing([40], null, 800, shape);
    expect(points).toEqual([{ x: 800, y: floor - shape.rise }]);
    expect(line.startsWith('M-60')).toBe(true);
  });

  it('keeps every shape’s curve under its words', () => {
    for (const one of [...Object.values(QUAY_SHAPES), ...Object.values(QUAY_SPANS)])
      expect(one.rise).toBeLessThan(one.scene - 100);
  });
});

describe('quayDrawing with a period still running', () => {
  const wide = QUAY_SPANS.wide;

  it('stops the curve at now and hangs the objective at the period’s end', () => {
    const { points, end, goal, passed } = quayDrawing([10, 20, 30], null, 900, wide, {
      slots: 30,
      goal: 100,
    });
    expect(points.at(-1)?.x).toBe(90);
    expect(end).toEqual(points.at(-1));
    expect(goal?.x).toBeGreaterThan(800);
    expect(goal?.y).toBe(wide.scene - 32 - wide.rise);
    expect(passed).toBeNull();
  });

  it('marks the step that passed the objective, and hangs none ahead any more', () => {
    const { goal, passed, points } = quayDrawing([50, 120, 150], null, 900, wide, { slots: 3, goal: 100 });
    expect(goal).toBeNull();
    expect(passed).toEqual(points[1]);
  });

  it('never climbs into the figure’s corner, whatever the month did', () => {
    const { points } = quayDrawing([95, 96, 97, 98], [100, 100, 100, 100], 1100, wide, {
      slots: 30,
      goal: 100,
    });
    for (const point of points) if (point.x < 380) expect(point.y).toBeGreaterThanOrEqual(196);
  });

  it('lights nothing before the first sale', () => {
    expect(quayDrawing([0, 0], null, 900, wide, { slots: 30, goal: null })).toMatchObject({
      lit: false,
      before: null,
      goal: null,
      end: null,
    });
  });
});
