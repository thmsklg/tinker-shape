import { beforeAll, describe, expect, it } from 'vitest';
import { createExtrusion, createPrimitive, createSketch } from '../src/document/factory';
import { findSketch } from '../src/document/features';
import { canStandAt, planeOn, removeBodies, ungroup } from '../src/document/operations';
import { deserialize, serialize } from '../src/document/serializer';
import { placesOf } from '../src/document/sketch';
import type { Body, EdgeRef, Feature, SketchFeature, Vec3 } from '../src/document/types';
import { flattened, seenFrom, withEdge } from '../src/document/usedEdges';
import { Evaluator } from '../src/geometry/evaluate';
import { offset, trimmed } from '../src/sketch/edit';
import { SketchSolver } from '../src/sketch/solver';
import { box, Design, measureWith } from './design';
import { loadKernels } from './kernel';

let evaluator: Evaluator;
let solver: SketchSolver;
beforeAll(async () => {
  evaluator = new Evaluator(await loadKernels());
  solver = await SketchSolver.load();
});

const sketchOf = (design: Design, id: string) => design.doc.features.find((f) => f.id === id) as SketchFeature;
const replace = (design: Design, next: Feature) => {
  design.doc = { ...design.doc, features: design.doc.features.map((f) => (f.id === next.id ? next : f)) };
};

/** Edges of a body whose points all pass the test, in the body's coordinates. */
const edgesOf = (design: Design, id: string, test: (point: Vec3) => boolean): EdgeRef[] =>
  design.mesh(id).exact!.edges.flatMap(({ points, ref }) => {
    const all = Array.from({ length: points.length / 3 }, (_, i) => Array.from(points.slice(i * 3, i * 3 + 3)) as Vec3);
    return ref && all.every(test) ? [ref] : [];
  });

/** What the app does when edges are clicked. */
async function use(design: Design, sketch: string, body: string, edges: EdgeRef[]) {
  for (const [i, edge] of edges.entries()) {
    const { recipe, matrix } = seenFrom(design.doc, sketch, body);
    const shape = (await measureWith(evaluator).edge(recipe, edge, design.doc.assets))!;
    const next = withEdge(sketchOf(design, sketch), { curve: `${body}-${i}`, body, edge }, flattened(shape, matrix));
    replace(design, solver.solve(next)!.sketch);
  }
  await design.settle();
}

async function start(body: Body, height = 0) {
  const sketch = createSketch({ origin: [0, 0, height], normal: [0, 0, 1] });
  const design = new Design(evaluator);
  design.doc = { ...design.doc, features: [body, sketch] };
  await design.settle();
  return { design, sketch: sketch.id, body: body.id };
}
const isTop = ([, , z]: Vec3) => z > 9.99;
const ends = (design: Design, id: string) => {
  const points = [...placesOf(sketchOf(design, id)).values()].slice(1);
  return [0, 1].map((i) => [Math.min(...points.map((p) => p[i])), Math.max(...points.map((p) => p[i]))]);
};

describe('edges of a part in a sketch', () => {
  it('follow the part when it changes, and take along what is made from them', async () => {
    const { design, sketch, body } = await start(box([40, 20, 20], [5, 0, 10]));
    await use(design, sketch, body, edgesOf(design, body, isTop));
    expect(sketchOf(design, sketch).points).toHaveLength(4);
    expect(ends(design, sketch)).toEqual([[-15, 25], [-10, 10]]);

    const post = createExtrusion(sketch);
    design.add(post);
    await design.settle();
    const { [0]: volume } = [design.volume(post.id)];
    design.change(body, { size: [60, 20, 20] });
    await design.settle();
    expect(ends(design, sketch)).toEqual([[-25, 35], [-10, 10]]);
    expect(design.volume(post.id)).toBeCloseTo(volume * 1.5, 3);
    expect(design.mesh(post.id).problems).toEqual([]);
  });

  it('cannot be dragged or trimmed, but drawn once more at a distance', async () => {
    const { design, sketch, body } = await start(box([40, 20, 20]));
    await use(design, sketch, body, edgesOf(design, body, isTop));
    const before = sketchOf(design, sketch);
    const point = before.points[0];
    const pulled = solver.solve(before, [{ point: point.id, to: [99, 99] }])!;
    expect(pulled.freedom).toBe(0);
    expect(pulled.sketch.points).toEqual(before.points);
    expect(() => trimmed(before, before.curves[0].id, point.at)).toThrow('follows an edge');

    replace(design, solver.solve(offset(before, before.curves[0].id, 3).sketch)!.sketch);
    const outward = ends(design, sketch)[0][1] > 20 ? 3 : 0;
    expect(ends(design, sketch)[0][1]).toBeCloseTo(20 + outward);
    design.change(body, { size: [50, 20, 20] });
    await design.settle();
    expect(ends(design, sketch)[0][1]).toBeCloseTo(25 + outward);
    expect(sketchOf(design, sketch).adrift).toBeUndefined();
  });

  it('can be round, also where the part is rounded', async () => {
    const round = await start({ ...createPrimitive('cylinder', [3, 4, 0]), size: [20, 20, 20] } as Body);
    await use(round.design, round.sketch, round.body, edgesOf(round.design, round.body, isTop));
    expect(sketchOf(round.design, round.sketch).curves).toMatchObject([{ kind: 'circle', radius: 10 }]);
    round.design.change(round.body, { size: [30, 30, 20] });
    await round.design.settle();
    expect(sketchOf(round.design, round.sketch)).toMatchObject({ curves: [{ radius: 15 }], points: [{ at: [3, 4] }] });
  });

  it('say so when the edge is gone, and come back with it', async () => {
    const { design, sketch, body } = await start(box([40, 20, 20]));
    await use(design, sketch, body, edgesOf(design, body, isTop));
    const plate = design.body(body);
    design.change(body, { kind: 'cylinder' } as Partial<Body>);
    await design.settle();
    expect(sketchOf(design, sketch).adrift).toBe(true);
    replace(design, plate);
    await design.settle();
    expect(sketchOf(design, sketch).adrift).toBeUndefined();
  });

  it('turn into lines of its own when the part is deleted', async () => {
    const { design, sketch, body } = await start(box([40, 20, 20]));
    await use(design, sketch, body, edgesOf(design, body, isTop));
    expect(canStandAt(design.doc.features, design.doc.features[1], 0)).toBe(false);
    const copy = deserialize(serialize('x', design.doc)).doc;
    expect(copy.features).toEqual(JSON.parse(JSON.stringify(design.doc.features)));
    design.doc = removeBodies(design.doc, [body]);
    expect(sketchOf(design, sketch)).toMatchObject({ uses: undefined, curves: { length: 4 } });
    expect(solver.solve(sketchOf(design, sketch))!.freedom).toBeGreaterThan(0);
  });

  it('are refused where they would not be lines or circles', async () => {
    const { design, sketch, body } = await start(box([40, 20, 20]));
    const [upright] = edgesOf(design, body, ([x, y]) => x > 19 && y > 9);
    await expect(use(design, sketch, body, [upright])).rejects.toThrow('only a point');
  });
});

it('ungrouping leaves a sketch on the group where it is', async () => {
  const [a, b] = [box([20, 20, 20]), box([20, 20, 20], [10, 0, 0])];
  const design = new Design(evaluator, a, b);
  const group = design.group('union', [a.id, b.id]);
  const top = design.mesh(group).exact!.faces.find((f) => f.flat && f.flat.normal[2] > 0.99)!;
  const plane = planeOn(design.doc, group, { origin: [0, 0, 10], normal: [0, 0, 1] });
  const sketch = { ...createSketch(plane), on: { body: group, face: top.ref } };
  design.doc = { ...design.doc, features: [...design.doc.features, sketch] };
  await design.settle();
  const before = findSketch(design.doc, sketch.id)!.plane;
  design.doc = ungroup(design.doc, group);
  await design.settle();
  expect(sketchOf(design, sketch.id).on).toBeUndefined();
  expect(findSketch(design.doc, sketch.id)!.plane.origin).toEqual(before.origin);
});
