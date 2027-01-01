import { beforeAll, describe, expect, it } from 'vitest';
import { createDraft, createExtrusion, createLoft, createRevolve, createShell, createSketch, createSweep } from '../src/document/factory';
import { bodyBefore, findSketch, recipeFor } from '../src/document/features';
import { cloneFeatures, mapBodies, planeOn, removeBodies, ungroup } from '../src/document/operations';
import type { Body, Curve, Feature, SketchFeature, SketchPlane, Vec2, Vec3 } from '../src/document/types';
import { Evaluator } from '../src/geometry/evaluate';
import { box, Design } from './design';
import { loadKernels } from './kernel';

const TOP: SketchPlane = { origin: [0, 0, 0], normal: [0, 0, 1] };
const FRONT: SketchPlane = { origin: [0, 0, 0], normal: [0, -1, 0] };

/** A drawing whose points are named after their place in the list, joined up by lines. */
function outline(points: Vec2[], plane = TOP, closed = true): SketchFeature {
  const sketch = createSketch(plane);
  const ids = points.map((_, i) => `${sketch.id}-p${i}`);
  const curves = ids.slice(closed ? 0 : 1).map((id, i): Curve => ({
    id: `${sketch.id}-c${i}`, kind: 'line', from: closed ? id : ids[i], to: closed ? ids[(i + 1) % ids.length] : id,
  }));
  return { ...sketch, points: points.map((at, i) => ({ id: ids[i], at })), curves };
}
const rectangle = ([x1, y1]: Vec2, [x2, y2]: Vec2, plane = TOP) => outline([[x1, y1], [x2, y1], [x2, y2], [x1, y2]], plane);
const ring = (center: Vec2, radius: number, plane = TOP): SketchFeature => {
  const sketch = createSketch(plane);
  const point = `${sketch.id}-m`;
  return { ...sketch, points: [{ id: point, at: center }], curves: [{ id: `${sketch.id}-c`, kind: 'circle', center: point, radius }] };
};

let evaluator: Evaluator;
beforeAll(async () => {
  evaluator = new Evaluator(await loadKernels());
});

async function designOf(...features: Feature[]): Promise<Design> {
  const design = new Design(evaluator);
  design.doc = { ...design.doc, features };
  await design.settle();
  return design;
}
const patch = (design: Design, id: string, change: object) => {
  design.doc = { ...design.doc, features: design.doc.features.map((f) => (f.id === id ? ({ ...f, ...change } as Feature) : f)) };
};
const near = (a: number[], b: number[], digits = 3) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));
/** The name of the face of a body that looks this way and lies furthest out. */
function faceTowards(design: Design, id: string, normal: Vec3) {
  const along = (v: Vec3) => v.reduce((sum, x, i) => sum + x * normal[i], 0);
  const faces = design.mesh(id).exact!.faces.filter((f) => f.flat && along(f.flat.normal) > 0.999);
  return faces.sort((a, b) => along(b.flat!.origin) - along(a.flat!.origin))[0];
}

describe('revolve', () => {
  it('turns an outline around a line beside it', async () => {
    const drawing = rectangle([10, 0], [15, 4]);
    const body = createRevolve(drawing.id, 'up');
    const design = await designOf(drawing, body);
    expect(design.volume(body.id)).toBeCloseTo(Math.PI * (225 - 100) * 4, 1);
    near(design.body(body.id).size, [30, 4, 30]);
    near(design.body(body.id).position, [0, 2, 0]);
    patch(design, body.id, { angle: 90 });
    await design.settle();
    expect(design.volume(body.id)).toBeCloseTo((Math.PI * 125 * 4) / 4, 1);
    expect(design.mesh(body.id).problems).toEqual([]);
  });

  it('follows its sketch, and says when the line runs through the outline', async () => {
    const drawing = rectangle([10, 0], [15, 4]);
    const body = createRevolve(drawing.id, 'up');
    const design = await designOf(drawing, body);
    patch(design, drawing.id, { points: rectangle([20, 0], [25, 4]).points.map((p, i) => ({ ...p, id: drawing.points[i].id })) });
    await design.settle();
    expect(design.body(body.id).size[0]).toBeCloseTo(50);
    patch(design, body.id, { axis: 'across' });
    patch(design, drawing.id, { points: rectangle([20, -2], [25, 4]).points.map((p, i) => ({ ...p, id: drawing.points[i].id })) });
    await design.settle();
    expect(() => design.mesh(body.id)).toThrow('runs through the outline');
  });
});

describe('sweep and loft', () => {
  it('leads an outline along lines with a corner', async () => {
    const drawing = rectangle([-1, -1], [1, 1]);
    const path = outline([[0, 0], [0, 20], [30, 20]], FRONT, false);
    const body = createSweep(drawing.id, path.id);
    const design = await designOf(drawing, path, body);
    // Mitred at the corner, so the middle line is as long as the lines are.
    expect(design.volume(body.id)).toBeCloseTo(4 * 50, 2);
    near(design.body(body.id).size, [31, 2, 21]);
    expect(design.mesh(body.id).exact!.faces.map((f) => f.ref.name)).toContain(`${body.id}/start`);
  });

  it('makes a pipe from a ring', async () => {
    const drawing = ring([0, 0], 3);
    const inner = ring([0, 0], 2);
    const both = {
      ...drawing, points: drawing.points, curves: [...drawing.curves, { ...inner.curves[0], center: drawing.points[0].id } as Curve],
    };
    const path = outline([[0, 30], [0, 0]], FRONT, false);
    const body = createSweep(both.id, path.id);
    const design = await designOf(both, path, body);
    expect(design.volume(body.id)).toBeCloseTo(Math.PI * 5 * 30, 1);
  });

  it('goes from one sketch to the next', async () => {
    const low = rectangle([-10, -10], [10, 10]);
    const high = rectangle([-5, -5], [5, 5], { ...TOP, origin: [0, 0, 12] });
    const body = { ...createLoft([low.id, high.id]), straight: true } as Body;
    const design = await designOf(low, high, body);
    expect(design.volume(body.id)).toBeCloseTo((12 / 3) * (400 + 100 + 200), 2);
    near(design.body(body.id).position, [0, 0, 6]);
    const edge = design.mesh(body.id).exact!.edges.find((e) => e.ref)!.ref!;
    design.round(body.id, 1, [edge]);
    patch(design, high.id, { plane: { ...TOP, origin: [0, 0, 20] } });
    await design.settle();
    expect(design.body(body.id).size[2]).toBeCloseTo(20);
    expect(design.mesh(body.id).problems).toEqual([]);
  });
});

it('knows which triangles belong to which face, so the one clicked is the one meant', async () => {
  const base = box([20, 20, 10]);
  const { positions, indices, exact } = (await designOf(base)).mesh(base.id);
  for (const { first, count, flat } of exact!.faces) {
    for (const corner of indices.slice(first * 3, (first + count) * 3)) {
      const at = flat!.origin.map((v, i) => positions[corner * 3 + i] - v);
      expect(at.reduce((sum, v, i) => sum + v * flat!.normal[i], 0)).toBeCloseTo(0);
    }
  }
  expect(exact!.faces.reduce((sum, f) => sum + f.count, 0)).toBe(indices.length / 3);
});

describe('a sketch on a face', () => {
  const onTop = (design: Design, id: string, drawing: SketchFeature): SketchFeature => {
    const { ref, flat } = faceTowards(design, id, [0, 0, 1]);
    const body = bodyBefore(design.doc, id)!;
    const origin = flat!.origin.map((v, i) => v + body.position[i]) as Vec3;
    return { ...drawing, plane: planeOn(design.doc, id, { origin, normal: [0, 0, 1] }), on: { body: id, face: ref } };
  };

  async function peg() {
    const base = box([20, 20, 10], [0, 0, 5]);
    const design = await designOf(base);
    const drawing = onTop(design, base.id, rectangle([-2, -2], [2, 2]));
    const post = { ...createExtrusion(drawing.id), depth: 6 };
    design.doc = { ...design.doc, features: [...design.doc.features, drawing, post] };
    await design.settle();
    return { design, base, drawing, post };
  }

  it('goes along when the part moves, turns or gets higher', async () => {
    const { design, base, post } = await peg();
    near(design.body(post.id).position, [0, 0, 13]);
    design.change(base.id, { position: [30, 0, 5] });
    await design.settle();
    near(design.body(post.id).position, [30, 0, 13]);
    design.change(base.id, { size: [20, 20, 40], position: [30, 0, 20] });
    await design.settle();
    near(design.body(post.id).position, [30, 0, 43]);
    design.change(base.id, { rotation: [0, 90, 0] });
    await design.settle();
    near(design.body(post.id).position, [53, 0, 20]);
  });

  it('stays joined to the part inside a group, wherever that is moved', async () => {
    const { design, base, post } = await peg();
    const id = design.group('union', [base.id, post.id]);
    await design.settle();
    expect(design.volume(id)).toBeCloseTo(4000 + 96);
    near(design.body(id).position, [0, 0, 8]);
    design.change(id, { position: [100, 0, 8] });
    const before = design.doc;
    const { position } = design.body(base.id);
    design.change(base.id, { size: [20, 20, 30], position: [position[0], position[1], position[2] + 10] });
    await design.settle(before);
    expect(design.volume(id)).toBeCloseTo(12000 + 96);
    near(design.body(id).size, [20, 20, 36]);
    near(design.body(id).position, [100, 0, 18]);
    design.doc = ungroup(design.doc, id);
    near(design.body(post.id).position, [100, 0, 33]);
    near(design.body(base.id).position, [100, 0, 15]);
  });

  it('moves once when both are moved or copied together', async () => {
    const { design, base, post, drawing } = await peg();
    const moved = mapBodies([base.id, post.id], (b) => ({ ...b, position: [b.position[0] + 7, 0, b.position[2]] }))(design.doc);
    near(bodyBefore(moved, post.id)!.position, [7, 0, 13]);
    const copies = cloneFeatures(design.doc.features, [5, 0, 0], [base.id, post.id]);
    const both = { ...design.doc, features: [...design.doc.features, ...copies] };
    near(bodyBefore(both, copies[2].id)!.position, [5, 0, 13]);
    const left = removeBodies(design.doc, [base.id]);
    near(findSketch(left, drawing.id)!.plane.origin, [0, 0, 10]);
    near(bodyBefore(left, post.id)!.position, [0, 0, 13]);
  });

  it('stays where it was and says so when the face is gone', async () => {
    const { design, base, drawing, post } = await peg();
    design.doc = { ...design.doc, features: design.doc.features.map((f) => (f.id === base.id ? ({ ...f, kind: 'sphere' } as Feature) : f)) };
    await design.settle();
    expect((design.doc.features.find((f) => f.id === drawing.id) as SketchFeature).on!.lost).toBe(true);
    near(design.body(post.id).position, [0, 0, 13]);
  });
});

describe('shell and draft', () => {
  it('hollows a box out and keeps its size', async () => {
    const base = box([20, 20, 10]);
    const design = await designOf(base);
    const { ref } = faceTowards(design, base.id, [0, 0, 1]);
    const shell = createShell(base.id, [ref]);
    design.doc = { ...design.doc, features: [...design.doc.features, shell] };
    expect(design.volume(base.id)).toBeCloseTo(4000 - 16 * 16 * 8);
    design.change(base.id, { size: [40, 20, 10] });
    expect(design.volume(base.id)).toBeCloseTo(8000 - 36 * 16 * 8);
    expect(design.mesh(base.id).problems).toEqual([]);
    patch(design, shell.id, { thickness: 15 });
    expect(design.mesh(base.id).problems[0].message).toContain('no room');
    expect(design.volume(base.id)).toBeCloseTo(8000);
  });

  it('can have the new inner edges rounded', async () => {
    const base = box([20, 20, 10]);
    const design = await designOf(base);
    const shell = createShell(base.id, [faceTowards(design, base.id, [0, 0, 1]).ref]);
    design.doc = { ...design.doc, features: [...design.doc.features, shell] };
    const inner = design.mesh(base.id).exact!.edges.filter((e) => e.ref?.faces.every((f) => f.startsWith(shell.id)));
    expect(inner).toHaveLength(8);
    design.round(base.id, 1, inner.map((e) => e.ref!));
    design.change(base.id, { size: [30, 20, 10] });
    expect(design.mesh(base.id).problems).toEqual([]);
  });

  it('tilts sides away from a face', async () => {
    const base = box([20, 20, 10]);
    const design = await designOf(base);
    const sides = ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]] as Vec3[]).map((n) => faceTowards(design, base.id, n).ref);
    const draft = { ...createDraft(base.id, faceTowards(design, base.id, [0, 0, -1]).ref, sides), angle: 10 };
    design.doc = { ...design.doc, features: [...design.doc.features, draft] };
    const top = 20 - 2 * 10 * Math.tan(Math.PI / 18);
    expect(design.mesh(base.id).problems).toEqual([]);
    expect(design.volume(base.id)).toBeCloseTo((10 / 3) * (400 + top * top + 20 * top), 2);
  });
});

describe('patterns', () => {
  it('repeats a part in rows', async () => {
    const base = box([4, 4, 4], [10, 0, 0]);
    const design = await designOf(base);
    const id = design.group('pattern', [base.id], {
      kind: 'line', rows: [{ axis: 0, distance: 10, count: 3 }, { axis: 1, distance: 8, count: 2 }],
    });
    expect(design.volume(id)).toBeCloseTo(6 * 64);
    near(design.body(id).size, [24, 12, 4]);
    near(design.body(id).position, [20, 4, 0]);
  });

  it('repeats a hole around the middle of a part, and follows both', async () => {
    const plate = box([40, 40, 4]);
    const hole = box([4, 4, 10], [12, 0, 0]);
    const design = await designOf(plate, hole);
    const id = design.group('pattern', [hole.id], { kind: 'circle', axis: 2, around: plate.id, angle: 360, count: 4 });
    const cut = design.group('subtract', [plate.id, id]);
    await design.settle();
    expect(design.volume(cut)).toBeCloseTo(6400 - 4 * 64);
    patch(design, id, { repeat: { kind: 'circle', axis: 2, around: plate.id, angle: 360, count: 6 } });
    await design.settle();
    expect(design.volume(cut)).toBeCloseTo(6400 - 6 * 64);
    near(design.body(cut).size, [40, 40, 4]);
  });

  it('mirrors a part beside itself', async () => {
    const corner = outline([[2, 0], [12, 0], [2, 6]]);
    const part = { ...createExtrusion(corner.id), depth: 5 };
    const design = await designOf(corner, part);
    const id = design.group('pattern', [part.id], { kind: 'mirror', axis: 0, at: 0 });
    expect(design.volume(id)).toBeCloseTo(300);
    near(design.body(id).size, [24, 6, 5]);
    near(design.body(id).position, [0, 3, 2.5]);
    expect(recipeFor(design.doc, id).copies).toHaveLength(2);
  });
});

it('frees everything that made shapes leave in the kernel', async () => {
  const kernels = await loadKernels();
  const design = new Design(new Evaluator(kernels, 6));
  const ringed = rectangle([10, 0], [15, 4]);
  const turned = createRevolve(ringed.id, 'up');
  const outlined = rectangle([-1, -1], [1, 1]);
  const way = outline([[0, 0], [0, 20], [30, 20]], FRONT, false);
  const led = createSweep(outlined.id, way.id);
  const above = rectangle([-5, -5], [5, 5], { ...TOP, origin: [0, 0, 12] });
  const between = { ...createLoft([outlined.id, above.id]), straight: true } as Body;
  const hollow = box([20, 20, 10]);
  design.doc = { ...design.doc, features: [ringed, turned, outlined, way, led, above, between, hollow] };
  const top = faceTowards(design, hollow.id, [0, 0, 1]).ref;
  design.doc = { ...design.doc, features: [...design.doc.features, createShell(hollow.id, [top])] };
  const copies = design.group('pattern', [hollow.id], { kind: 'mirror', axis: 0, at: 30 });
  const run = async (from: number) => {
    for (let i = from; i < from + 8; i++) {
      patch(design, turned.id, { angle: 100 + i });
      patch(design, way.id, { plane: { ...FRONT, origin: [0, i / 10, 0] } });
      patch(design, above.id, { plane: { ...TOP, origin: [0, 0, 12 + i] } });
      design.change(hollow.id, { size: [20 + i, 20, 10] });
      await design.settle();
      for (const id of [turned.id, led.id, between.id, copies]) expect(design.mesh(id).problems).toEqual([]);
    }
    return kernels.occt.shapeCount;
  };
  const filled = await run(0);
  expect(await run(20)).toBe(filled);
});
