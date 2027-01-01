import { beforeAll, describe, expect, it } from 'vitest';
import { createSketch } from '../src/document/factory';
import { between, drawn, placesOf, profileOf } from '../src/document/sketch';
import type { Curve, Rule, SketchFeature, Vec2 } from '../src/document/types';
import { cornerRadius, extended, offset, rounded, trimmed } from '../src/sketch/edit';
import { anchorsOf, withValue, type Dimension } from '../src/sketch/rules';
import { SketchSolver } from '../src/sketch/solver';

let solver: SketchSolver;
beforeAll(async () => {
  solver = await SketchSolver.load();
});

/** A drawing from named points, and curves written as [name, ...points] or [name, centre, radius]. */
function sketchOf(points: Record<string, Vec2>, curves: [string, string, string | number, string?][], rules: Rule[] = []): SketchFeature {
  return {
    ...createSketch({ origin: [0, 0, 0], normal: [0, 0, 1] }),
    points: Object.entries(points).map(([id, at]) => ({ id, at })),
    curves: curves.map(([id, a, b, c]): Curve =>
      typeof b === 'number' ? { id, kind: 'circle', center: a, radius: b }
        : c ? { id, kind: 'arc', center: a, from: b, to: c } : { id, kind: 'line', from: a, to: b }),
    rules,
  };
}
const rectangle = (width: number, height: number, rules: Rule[] = []) =>
  sketchOf(
    { a: [0, 0], b: [width, 0], c: [width, height], d: [0, height] },
    [['ab', 'a', 'b'], ['bc', 'b', 'c'], ['cd', 'c', 'd'], ['da', 'd', 'a']],
    [
      { id: 'h1', kind: 'horizontal', line: 'ab' }, { id: 'h2', kind: 'horizontal', line: 'cd' },
      { id: 'v1', kind: 'vertical', line: 'bc' }, { id: 'v2', kind: 'vertical', line: 'da' },
      ...rules,
    ],
  );
/** What the app does with every change: the rules must hold together, and hold where things are. */
function solved(sketch: SketchFeature) {
  const result = solver.solve(sketch);
  expect(result).toBeDefined();
  expect(result!.redundant).toBe(false);
  const [was, is] = [placesOf(sketch), placesOf(result!.sketch)];
  for (const [id, at] of is) expect(between(at, was.get(id)!)).toBeLessThan(1e-3);
  return result!;
}
/** Gives a dimension another value, with the original outline held as the app does. */
function resized(sketch: SketchFeature, id: string, value: number): SketchFeature {
  const rule = sketch.rules.find((r) => r.id === id) as Dimension;
  const places = placesOf(sketch);
  const still = anchorsOf(sketch, rule).map((point) => ({ point, to: places.get(point)! }));
  const result = solver.solve(withValue(sketch, id, value), still);
  expect(result).toBeDefined();
  return result!.sketch;
}
const shapes = (sketch: SketchFeature) => sketch.curves.map((c) => drawn(c, placesOf(sketch)));

describe('trim', () => {
  const cross = sketchOf(
    { a: [-10, 0], b: [10, 0], c: [-4, -5], d: [-4, 5], e: [4, -5], f: [4, 5] },
    [['ab', 'a', 'b'], ['cd', 'c', 'd'], ['ef', 'e', 'f']],
    [{ id: 'h', kind: 'horizontal', line: 'ab' }, { id: 'l', kind: 'length', points: ['a', 'b'], value: 20 }],
  );

  it('takes the end of a line away', () => {
    const { sketch } = solved(trimmed(cross, 'ab', [-8, 0]));
    expect(shapes(sketch)[0]).toMatchObject({ from: [-4, 0], to: [10, 0] });
    expect(sketch.points.some((p) => p.id === 'a')).toBe(false);
    expect(sketch.rules.map((r) => r.kind)).toEqual(['horizontal', 'on']);
  });

  it('takes out the middle, and both pieces stay in line', () => {
    const { sketch } = solved(trimmed(cross, 'ab', [0, 0]));
    expect(sketch.curves).toHaveLength(4);
    expect(shapes(sketch).slice(0, 2)).toMatchObject([{ from: [-10, 0], to: [-4, 0] }, { from: [4, 0], to: [10, 0] }]);
  });

  it('makes an arc of a circle', () => {
    const drawing = sketchOf({ m: [0, 0], a: [0, -9], b: [0, 9] }, [['o', 'm', 5], ['ab', 'a', 'b']], [{ id: 'd', kind: 'diameter', curve: 'o', value: 10 }]);
    const { sketch } = solved(trimmed(drawing, 'o', [5, 0]));
    expect(shapes(sketch)[0]).toMatchObject({ kind: 'arc', radius: 5, from: [0, 5], to: [0, -5] });
    expect(sketch.rules).toContainEqual({ id: 'd', kind: 'radius', curve: 'o', value: 5 });
  });

  it('shortens an arc', () => {
    const drawing = sketchOf({ m: [0, 0], a: [5, 0], b: [-5, 0], c: [0, 0.5], d: [0, 9] }, [['arc', 'm', 'a', 'b'], ['cd', 'c', 'd']]);
    expect(shapes(solved(trimmed(drawing, 'arc', [-4, 3])).sketch)[0]).toMatchObject({ from: [5, 0], to: [0, 5] });
  });

  it('removes a curve that nothing crosses', () => {
    expect(trimmed(cross, 'cd', [-4, 3]).curves).toHaveLength(3);
    const alone = sketchOf({ a: [0, 0], b: [5, 0] }, [['ab', 'a', 'b']]);
    expect(trimmed(alone, 'ab', [1, 0])).toMatchObject({ curves: [], points: [] });
  });
});

describe('extend', () => {
  it('lengthens a line to the next curve', () => {
    const drawing = sketchOf({ a: [0, 0], b: [5, 0], c: [9, -5], d: [9, 5], e: [12, -5], f: [12, 5] }, [['ab', 'a', 'b'], ['ef', 'e', 'f'], ['cd', 'c', 'd']]);
    expect(shapes(solved(extended(drawing, 'ab', [4, 0])).sketch)[0]).toMatchObject({ from: [0, 0], to: [9, 0] });
    expect(() => extended(drawing, 'ab', [1, 0])).toThrow('nothing in that direction');
  });

  it('lengthens an arc either way', () => {
    const drawing = sketchOf({ m: [0, 0], a: [5, 0], b: [0, 5], c: [-9, 0], d: [-1, 0], e: [0, -1], f: [0, -9] }, [['arc', 'm', 'a', 'b'], ['cd', 'c', 'd'], ['ef', 'e', 'f']]);
    expect(shapes(solved(extended(drawing, 'arc', [0, 5])).sketch)[0]).toMatchObject({ to: [-5, 0] });
    expect(shapes(solved(extended(drawing, 'arc', [5, 0])).sketch)[0]).toMatchObject({ from: [0, -5] });
  });
});

describe('round a corner', () => {
  it('keeps the outline closed and its size measured', () => {
    const drawing = rectangle(20, 10, [{ id: 'w', kind: 'length', points: ['a', 'b'], value: 20 }]);
    expect(cornerRadius(drawing, 'b')).toBe(2);
    const { sketch, radius } = rounded(drawing, 'b', 2);
    const first = solved(sketch);
    expect(profileOf(first.sketch)).toMatchObject({ size: [20, 10], regions: [{}] });
    expect(profileOf(resized(first.sketch, radius, 3)).center).toEqual([10, 5]);
    const larger = solver.solve(withValue(withValue(first.sketch, radius, 4), 'w', 30))!;
    const arc = shapes(larger.sketch).find((c) => c.kind === 'arc')!;
    expect(arc.kind === 'arc' && arc.radius).toBeCloseTo(4);
    expect(profileOf(larger.sketch).size[0]).toBeCloseTo(30);
  });

  it('says when it does not fit', () => {
    expect(() => rounded(rectangle(20, 10), 'b', 10)).toThrow('no room');
    expect(() => rounded(sketchOf({ a: [0, 0], b: [5, 0] }, [['ab', 'a', 'b']]), 'a', 1)).toThrow('two lines meet');
  });
});

describe('offset', () => {
  const sizeOfCopy = (sketch: SketchFeature, count: number) => {
    const copies = sketch.curves.slice(-count);
    return profileOf({ ...sketch, curves: copies }).size;
  };

  it('draws a whole outline once more, inside or outside', () => {
    const { sketch, distance } = offset(rectangle(20, 10), 'ab', 2);
    const first = solved(sketch).sketch;
    expect(sizeOfCopy(first, 4)).toEqual([24, 14]);
    expect(profileOf(first).regions[0].holes).toHaveLength(1);
    const wider = resized(first, distance, 3);
    sizeOfCopy(wider, 4).forEach((v, i) => expect(v).toBeCloseTo([26, 16][i]));
    expect(sizeOfCopy(solved(offset(rectangle(20, 10), 'ab', -2).sketch).sketch, 4)).toEqual([16, 6]);
    expect(() => offset(rectangle(20, 10), 'ab', -6)).toThrow('no room');
  });

  it('follows the original, which settles the copy completely', () => {
    const drawing = rectangle(20, 10, [{ id: 'w', kind: 'length', points: ['a', 'b'], value: 20 }]);
    const { freedom } = solver.solve(drawing)!;
    const copied = solved(offset(drawing, 'ab', 2).sketch);
    expect(copied.freedom).toBe(freedom);
    const longer = resized(copied.sketch, 'w', 30);
    expect(sizeOfCopy(longer, 4)[0]).toBeCloseTo(34);
  });

  it('works for circles and for rounded corners', () => {
    const ring = sketchOf({ m: [0, 0] }, [['o', 'm', 5]]);
    expect(shapes(solved(offset(ring, 'o', -2).sketch).sketch)[1]).toMatchObject({ radius: 3 });
    const soft = solved(rounded(rounded(rectangle(20, 10), 'b', 3).sketch, 'c', 3).sketch);
    const { sketch, distance } = offset(soft.sketch, 'ab', 2);
    const copied = solved(sketch);
    expect(copied.freedom).toBe(soft.freedom);
    sizeOfCopy(copied.sketch, 6).forEach((v, i) => expect(v).toBeCloseTo([24, 14][i]));
    const wider = resized(copied.sketch, distance, 4);
    sizeOfCopy(wider, 6).forEach((v, i) => expect(v).toBeCloseTo([28, 18][i]));
    expect(shapes(wider).filter((c) => c.kind === 'arc').map((c) => c.kind === 'arc' && Math.round(c.radius))).toEqual([3, 3, 7, 7]);
  });
});
