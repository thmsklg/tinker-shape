import { beforeAll, describe, expect, it } from 'vitest';
import { createSketch } from '../src/document/factory';
import { placesOf, profileOf } from '../src/document/sketch';
import type { SketchFeature, Vec2 } from '../src/document/types';
import { draw, findAt, type DrawTool, type Spot } from '../src/sketch/draw';
import { constrained, dimensionFor, dimensionText, withValue, without } from '../src/sketch/rules';
import { SketchSolver } from '../src/sketch/solver';

const empty = createSketch({ origin: [0, 0, 0], normal: [0, 0, 1] });
const REACH = 1;
const spot = (sketch: SketchFeature, at: Vec2): Spot => findAt(sketch, at, REACH) ?? { at };

/** Clicks with a tool, as the user does. */
function click(tool: DrawTool, sketch: SketchFeature, ...places: Vec2[]): SketchFeature {
  let clicks: Spot[] = [];
  for (const at of places) {
    const drawing = draw(tool, sketch, [...clicks, spot(sketch, at)]);
    clicks = drawing.next;
    if (drawing.done) sketch = { ...drawing.sketch, rules: [...drawing.sketch.rules, ...drawing.hints] };
  }
  return sketch;
}

let solver: SketchSolver;
beforeAll(async () => {
  solver = await SketchSolver.load();
});

describe('drawing', () => {
  it('draws lines on from each other until the outline is closed', () => {
    const drawing = click('line', empty, [0, 0], [30, 0], [30, 20], [0, 0]);
    expect(drawing.curves).toHaveLength(3);
    // The first point is the origin itself, so it is not stored again.
    expect(drawing.points).toHaveLength(2);
    expect(profileOf(drawing).size).toEqual([30, 20]);
    expect(drawing.rules.map((r) => r.kind)).toEqual(['horizontal', 'vertical']);
  });

  it('draws rectangles from a corner or from the middle', () => {
    expect(profileOf(click('corner', empty, [5, 5], [25, 15]))).toMatchObject({ size: [20, 10], center: [15, 10] });
    const centred = click('centre', empty, [0, 0], [20, 10]);
    expect(profileOf(centred)).toMatchObject({ size: [40, 20], center: [0, 0] });
    const corner = centred.points.find((p) => p.at[0] === 20 && p.at[1] === 10)!;
    const { sketch } = solver.solve(centred, [{ point: corner.id, to: [30, 16] }])!;
    expect(profileOf(sketch).center[0]).toBeCloseTo(0, 2);
    expect(profileOf(sketch).size[0]).toBeCloseTo(60, 2);
  });

  it('draws arcs through the third click, on either side', () => {
    for (const side of [1, -1]) {
      const bow = click('arc', empty, [-10, 20], [10, 20], [0, 20 + 10 * side]);
      const closed = click('line', bow, [-10, 20], [10, 20]);
      const { size, center, problem } = profileOf(closed);
      expect(problem).toBeUndefined();
      expect(size[1]).toBeCloseTo(10, 3);
      expect(center[1]).toBeCloseTo(20 + 5 * side, 3);
    }
  });

  it('tells the rim of a small circle from its middle', () => {
    const small = click('circle', empty, [20, 0], [22, 0]);
    expect(findAt(small, [22, 0], 2.5)).toMatchObject({ curve: small.curves[0].id });
    expect(findAt(small, [20.5, 0], 2.5)).toMatchObject({ point: small.points[0].id });
  });

  it('ignores a shape without any size', () => {
    expect(click('corner', empty, [5, 5], [25, 5]).curves).toEqual([]);
    expect(click('circle', empty, [5, 5], [5, 5]).curves).toEqual([]);
  });
});

describe('constraints and dimensions', () => {
  const square = click('corner', empty, [5, 5], [25, 15]);
  const [south, east] = square.curves;

  it('measures what is picked and then sets it', () => {
    const width = dimensionFor(square, [south.id]);
    expect(dimensionText(width)).toBe('20');
    const measured = { ...square, rules: [...square.rules, width] };
    const { sketch } = solver.solve(withValue(measured, width.id, 42))!;
    expect(profileOf(sketch).size[0]).toBeCloseTo(42, 3);
  });

  it('measures angles, diameters and distances between things', () => {
    expect(dimensionText(dimensionFor(square, [south.id, east.id]))).toBe('90°');
    expect(dimensionText(dimensionFor(square, [south.id, square.curves[2].id]))).toBe('10');
    const round = click('circle', square, [50, 0], [56, 0]);
    expect(dimensionText(dimensionFor(round, [round.curves[4].id]))).toBe('⌀12');
    expect(dimensionText(dimensionFor(round, ['origin', round.curves[4].id]))).toBe('50');
  });

  it('notices when a dimension only repeats what others settle', () => {
    const rules = [...square.rules, dimensionFor(square, [south.id])];
    expect(solver.solve({ ...square, rules })!.redundant).toBe(false);
    const twice = [...rules, dimensionFor(square, [square.curves[2].id])];
    expect(solver.solve({ ...square, rules: twice })?.redundant ?? true).toBe(true);
  });

  it('says what to pick when a constraint does not fit', () => {
    expect(() => constrained(square, 'tangent', [south.id])).toThrow(/Pick a line and a circle/);
    expect(constrained(square, 'equal', [south.id, east.id]).rules.at(-1)).toMatchObject({ kind: 'equal' });
  });

  it('joins two points into one', () => {
    const corner = square.points[0].id;
    const tied = constrained(square, 'coincident', [corner, 'origin']);
    expect(tied.points).toHaveLength(3);
    const { sketch, freedom } = solver.solve(tied)!;
    expect(freedom).toBe(2);
    expect(placesOf(sketch).get('origin')).toEqual([0, 0]);
    expect(profileOf(sketch).problem).toBeUndefined();
  });

  it('takes along what cannot be without what is removed', () => {
    const left = without(square, [south.id]);
    expect(left.curves).toHaveLength(3);
    expect(left.rules).toHaveLength(3);
    expect(without(square, square.curves.map((c) => c.id))).toMatchObject({ points: [], curves: [], rules: [] });
  });
});
