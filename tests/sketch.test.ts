import { beforeAll, describe, expect, it } from 'vitest';
import { createExtrusion, createSketch } from '../src/document/factory';
import { findBody, findSketch, recipeFor, withDependencies } from '../src/document/features';
import { cloneFeatures, mapBodies, removeBodies } from '../src/document/operations';
import { deserialize, serialize } from '../src/document/serializer';
import { profileOf } from '../src/document/sketch';
import type { Curve, Extrusion, Rule, SketchFeature, SketchPlane, Vec2 } from '../src/document/types';
import { Evaluator, type Kernels } from '../src/geometry/evaluate';
import { SketchSolver } from '../src/sketch/solver';
import { box, Design } from './design';
import { loadKernels } from './kernel';

const TOP: SketchPlane = { origin: [0, 0, 0], normal: [0, 0, 1] };
const FRONT: SketchPlane = { origin: [0, 0, 0], normal: [0, -1, 0] };

const sketch = (points: Record<string, Vec2>, curves: Curve[], rules: Rule[] = [], plane = TOP): SketchFeature => ({
  ...createSketch(plane),
  points: Object.entries(points).map(([id, at]) => ({ id, at })),
  curves,
  rules,
});
const line = (id: string, from: string, to: string): Curve => ({ id, kind: 'line', from, to });
const circle = (id: string, center: string, radius: number): Curve => ({ id, kind: 'circle', center, radius });

const SIDES = [line('south', 'a', 'b'), line('east', 'b', 'c'), line('north', 'c', 'd'), line('west', 'd', 'a')];
const SQUARE: Rule[] = [
  { id: 'r1', kind: 'horizontal', line: 'south' },
  { id: 'r2', kind: 'vertical', line: 'east' },
  { id: 'r3', kind: 'horizontal', line: 'north' },
  { id: 'r4', kind: 'vertical', line: 'west' },
];
/** A rectangle with one corner at the origin of its plane. */
const rectangle = (width: number, height: number, plane = TOP) =>
  sketch({ a: [0, 0], b: [width, 0], c: [width, height], d: [0, height] }, SIDES, SQUARE, plane);

const at = (s: SketchFeature, id: string) => s.points.find((p) => p.id === id)!.at;

let solver: SketchSolver;
let kernels: Kernels;
beforeAll(async () => {
  [solver, kernels] = await Promise.all([SketchSolver.load(), loadKernels()]);
});

describe('solving', () => {
  it('gives lengths and angles the values that were asked for', () => {
    const drawing = rectangle(30, 20);
    const rules: Rule[] = [
      ...SQUARE,
      { id: 'w', kind: 'length', points: ['a', 'b'], value: 50 },
      { id: 'h', kind: 'distance', point: 'd', line: 'south', value: 12 },
    ];
    const solved = solver.solve({ ...drawing, rules })!;
    expect(at(solved.sketch, 'b')[0] - at(solved.sketch, 'a')[0]).toBeCloseTo(50, 3);
    expect(at(solved.sketch, 'd')[1] - at(solved.sketch, 'a')[1]).toBeCloseTo(12, 3);
    // Only where it lies is still open: sideways and upwards.
    expect(solved.freedom).toBe(2);
  });

  it('settles a drawing completely once it is tied to the origin', () => {
    const drawing = sketch({ b: [30, 2] }, [line('l', 'origin', 'b')], [
      { id: 'h', kind: 'horizontal', line: 'l' },
      { id: 'w', kind: 'length', points: ['origin', 'b'], value: 25 },
    ]);
    const solved = solver.solve(drawing)!;
    expect(solved.freedom).toBe(0);
    expect(at(solved.sketch, 'b')).toEqual([25, 0]);
  });

  it('keeps the rules while a point is dragged', () => {
    const { sketch: dragged } = solver.solve(rectangle(30, 20), [{ point: 'c', to: [45, 33] }])!;
    expect(at(dragged, 'c')[0]).toBeCloseTo(45, 2);
    expect(at(dragged, 'c')[1]).toBeCloseTo(33, 2);
    expect(at(dragged, 'b')[0]).toBeCloseTo(at(dragged, 'c')[0], 3);
    expect(at(dragged, 'd')[1]).toBeCloseTo(at(dragged, 'c')[1], 3);
  });

  it('refuses rules that contradict each other', () => {
    const rules: Rule[] = [
      ...SQUARE,
      { id: 'w', kind: 'length', points: ['a', 'b'], value: 50 },
      { id: 'x', kind: 'length', points: ['d', 'c'], value: 40 },
    ];
    expect(solver.solve({ ...rectangle(30, 20), rules })).toBeUndefined();
  });

  it('makes a line run on smoothly into an arc, and circles equally large', () => {
    const drawing = sketch(
      { p: [-20, 1], q: [0, 0], m: [1, 10], e: [11, 10], c1: [50, 0], c2: [80, 0] },
      [
        line('l', 'p', 'q'), { id: 'arc', kind: 'arc', center: 'm', from: 'q', to: 'e' },
        circle('o1', 'c1', 5), circle('o2', 'c2', 8),
      ],
      [
        { id: 't', kind: 'tangent', of: ['l', 'arc'] },
        { id: 'r', kind: 'radius', curve: 'arc', value: 10 },
        { id: 'same', kind: 'equal', of: ['o1', 'o2'] },
        { id: 'd', kind: 'diameter', curve: 'o1', value: 12 },
      ],
    );
    const { sketch: solved } = solver.solve(drawing)!;
    const [p, q, m] = ['p', 'q', 'm'].map((id) => at(solved, id));
    expect(Math.hypot(q[0] - m[0], q[1] - m[1])).toBeCloseTo(10, 2);
    expect((q[0] - p[0]) * (m[0] - q[0]) + (q[1] - p[1]) * (m[1] - q[1])).toBeCloseTo(0, 1);
    expect(solved.curves[3]).toMatchObject({ radius: 6 });
  });
});

describe('outlines', () => {
  it('finds holes, and ignores construction and loose ends', () => {
    const drawing = rectangle(40, 20);
    const more: SketchFeature = {
      ...drawing,
      points: [...drawing.points, { id: 'm', at: [20, 10] }, { id: 'z', at: [60, 60] }],
      curves: [
        ...drawing.curves, circle('bore', 'm', 5),
        { ...circle('guide', 'm', 30), construction: true }, line('loose', 'm', 'z'),
      ],
    };
    const { regions, size, problem } = profileOf(more);
    expect(problem).toBeUndefined();
    expect(regions).toHaveLength(1);
    expect(regions[0].holes).toHaveLength(1);
    expect(size).toEqual([40, 20]);
  });

  it('says what is wrong instead of guessing', () => {
    const open = rectangle(10, 10);
    expect(profileOf({ ...open, curves: open.curves.slice(1) }).problem).toMatch(/no closed outline/);
    const crossing = { ...open, curves: [...open.curves, circle('o', 'c', 3)] };
    expect(profileOf(crossing).problem).toMatch(/cross/);
  });
});

describe('extruding', () => {
  const extruded = (drawing: SketchFeature, patch: Partial<Extrusion> = {}) => {
    const design = new Design(new Evaluator(kernels));
    const body = { ...createExtrusion(drawing.id), depth: 10, ...patch } as Extrusion;
    design.doc = { ...design.doc, features: [drawing, body] };
    return { design, id: body.id };
  };
  const redraw = (design: Design, next: SketchFeature) => {
    design.doc = { ...design.doc, features: design.doc.features.map((f) => (f.id === next.id ? next : f)) };
  };

  it('gives an outline with a hole a depth, exactly', () => {
    const plate = rectangle(40, 20);
    const { design, id } = extruded({
      ...plate,
      points: [...plate.points, { id: 'm', at: [20, 10] }],
      curves: [...plate.curves, circle('bore', 'm', 5)],
    });
    expect(design.volume(id)).toBeCloseTo((40 * 20 - Math.PI * 25) * 10, 2);
    expect(design.body(id)).toMatchObject({ position: [20, 10, 5], size: [40, 20, 10] });
  });

  it('stands on its plane, whichever that is', () => {
    const { design, id } = extruded(rectangle(40, 20, FRONT));
    const { min, max } = new Evaluator(kernels).bounds(recipe(design, id), {});
    min.forEach((v, i) => expect(v).toBeCloseTo([0, -10, 0][i], 3));
    max.forEach((v, i) => expect(v).toBeCloseTo([40, 0, 20][i], 3));
    const below = extruded(rectangle(40, 20), { reverse: true });
    expect(below.design.body(below.id).position).toEqual([20, 10, -5]);
  });

  it('follows its sketch, and keeps what was done to it since', () => {
    const drawing = rectangle(40, 20);
    const { design, id } = extruded(drawing);
    design.change(id, { position: [25, 10, 5] });
    const edge = design.round(id, 2, [{ faces: [`${id}/end`, `${id}/east`].sort() }]);
    redraw(design, { ...rectangle(60, 20), id: drawing.id });
    expect(design.body(id)).toMatchObject({ position: [35, 10, 5], size: [60, 20, 10] });
    const { problems } = design.mesh(id);
    expect(problems.filter((p) => p.featureId === edge)).toEqual([]);
    expect(design.volume(id)).toBeCloseTo(60 * 20 * 10 - (4 - Math.PI) * 20, 2);
  });

  it('takes a new size like any other part', () => {
    const { design, id } = extruded(rectangle(40, 20));
    design.change(id, { size: [80, 20, 30], position: [40, 10, 15] });
    expect(design.body(id)).toMatchObject({ size: [80, 20, 30], position: [40, 10, 15] });
    expect(design.volume(id)).toBeCloseTo(80 * 20 * 30, 1);
  });

  it('names every side after its curve, also round ones', () => {
    const drawing = sketch(
      { a: [0, 0], b: [20, 0], c: [20, 10], d: [0, 10], m: [20, 5] },
      [line('south', 'a', 'b'), { id: 'bow', kind: 'arc', center: 'm', from: 'b', to: 'c' }, line('north', 'c', 'd'), line('west', 'd', 'a')],
    );
    const { design, id } = extruded(drawing);
    expect(design.volume(id)).toBeCloseTo((200 + (Math.PI * 25) / 2) * 10, 2);
    const names = design.mesh(id).exact!.edges.flatMap((e) => e.ref?.faces ?? []);
    for (const side of ['south', 'bow', 'north', 'west', 'start', 'end']) expect(names).toContain(`${id}/${side}`);
  });

  it('cuts into another part', () => {
    const { design, id } = extruded(rectangle(10, 10));
    const block = box([40, 40, 40]);
    design.add(block);
    const cut = design.group('subtract', [block.id, id]);
    expect(design.volume(cut)).toBeCloseTo(40 ** 3 - 1000, 1);
  });

  it('is copied with its sketch, saved, and removed without it', () => {
    const { design, id } = extruded(rectangle(10, 10));
    const copies = cloneFeatures(withDependencies(design.doc, id), [5, 0, 0], [id]);
    const copied = { ...design.doc, features: [...design.doc.features, ...copies] };
    const copy = findBody(copied, copies[1].id)!;
    expect(copy.position).toEqual([10, 5, 5]);
    expect(copies[1]).toMatchObject({ sketch: copies[0].id });
    expect(deserialize(serialize('Drawn', design.doc)).doc.features).toEqual(design.doc.features);
    const sketchId = (design.doc.features[1] as Extrusion).sketch;
    expect(findSketch(removeBodies(design.doc, [id]), sketchId)).toBeDefined();
  });

  it('leaves its stored place alone when only its colour changes', () => {
    const { design, id } = extruded(rectangle(40, 20, FRONT));
    const painted = mapBodies([id], (b) => ({ ...b, color: '#123456' }))(design.doc);
    expect(painted.features[1]).toEqual({ ...design.doc.features[1], color: '#123456' });
  });
});

const recipe = (design: Design, id: string) => recipeFor(design.doc, id);
