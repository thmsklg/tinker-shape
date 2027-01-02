import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createPrimitive, PRIMITIVES } from '../src/document/factory';
import { recipeFor, visibleBodies } from '../src/document/features';
import { mirrorBody, refitGroup, ungroup, withGroup } from '../src/document/operations';
import { deserialize } from '../src/document/serializer';
import { bodyMatrix } from '../src/document/transform';
import type { Body, PrimitiveKind, Vec3 } from '../src/document/types';
import { Evaluator, type BodyMesh } from '../src/geometry/evaluate';
import { textAspect } from '../src/geometry/exact/text';
import { box, Design } from './design';
import { loadKernels } from './kernel';

let kernels: Awaited<ReturnType<typeof loadKernels>>;
let evaluator: Evaluator;
beforeAll(async () => {
  kernels = await loadKernels();
  evaluator = new Evaluator(kernels);
});

const single = (body: Body) => new Design(evaluator, body);
const volume = (body: Body) => single(body).volume(body.id);
const SIZE: Vec3 = [12, 34, 5];

/** Volume enclosed by the triangles; only positive if they all face outwards and leave no gap. */
function meshVolume({ positions, indices }: BodyMesh): number {
  const mesh = new kernels.manifold.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices });
  const solid = new kernels.manifold.Manifold(mesh.merge());
  const result = solid.volume();
  solid.delete();
  return result;
}

describe('primitives', () => {
  // The size of a gear is that of the circle around its teeth, which not all sides have a tooth to reach.
  it.each((Object.keys(PRIMITIVES) as PrimitiveKind[]).filter((kind) => kind !== 'gear'))(
    '%s fills its stated size with a closed solid',
    (kind) => {
      const body = { ...createPrimitive(kind), size: SIZE };
      const design = single(body);
      design.sizeOf(body.id).forEach((s, i) => expect(Math.abs(s - SIZE[i])).toBeLessThan(0.05));
      expect(design.volume(body.id)).toBeGreaterThan(0);
      const drawn = meshVolume(design.mesh(body.id));
      expect(drawn / design.volume(body.id)).toBeGreaterThan(0.98);
      expect(drawn / design.volume(body.id)).toBeLessThan(1.02);
    },
  );

  it('has exactly round shapes', () => {
    const size: Vec3 = [20, 20, 10];
    expect(volume({ ...createPrimitive('cylinder'), size })).toBeCloseTo(Math.PI * 1000, 6);
    expect(volume({ ...createPrimitive('sphere'), size: [20, 20, 20] })).toBeCloseTo((4 / 3) * Math.PI * 1000, 6);
    expect(volume({ ...createPrimitive('cone'), size })).toBeCloseTo((Math.PI * 1000) / 3, 6);
  });

  it.each([3, 4, 7])('fills its size with %i flat sides too', (sides) => {
    for (const kind of ['cylinder', 'cone', 'ring'] as const) {
      const body = { ...createPrimitive(kind), size: SIZE, sides } as Body;
      single(body).sizeOf(body.id).forEach((s, i) => expect(s).toBeCloseTo(SIZE[i], 3));
      expect(volume(body)).toBeGreaterThan(0);
    }
  });

  it('measures text proportionally to its length', () => {
    expect(textAspect(kernels.font, 'WWWW')).toBeGreaterThan(textAspect(kernels.font, 'W') * 3);
  });

  it('cuts the holes out of letters, but keeps what is inside them', () => {
    const text = (t: string): Body => ({ ...createPrimitive('text'), text: t, size: [10, 10, 1] }) as Body;
    const filled = volume(text('I'));
    expect(volume(text('O'))).toBeLessThan(filled * 0.8);
    expect(volume(text('©'))).toBeGreaterThan(0);
    expect(volume(text('ä8%'))).toBeGreaterThan(0);
  });
});

describe('groups', () => {
  const pair = () => new Design(evaluator, box([10, 10, 10]), box([10, 10, 10], [5, 0, 0]));
  const ids = (design: Design) => design.doc.features.map((f) => f.id);

  it.each([['union', 1500], ['subtract', 500], ['intersect', 500]] as const)('%s', (op, expected) => {
    const design = pair();
    expect(design.volume(design.group(op, ids(design)))).toBeCloseTo(expected);
  });

  it('intersects more than two bodies one after another', () => {
    const design = pair();
    design.add(box([2, 10, 10], [1, 0, 0]));
    expect(design.volume(design.group('intersect', ids(design)))).toBeCloseTo(200);
  });

  it('cuts holes out of solids', () => {
    const drill: Body = { ...createPrimitive('cylinder', [0, 0, 0]), size: [6, 6, 10], hole: true };
    const design = new Design(evaluator, box([20, 20, 4]), drill);
    const id = design.group('group', ids(design));
    expect(design.volume(id)).toBeCloseTo(1600 - Math.PI * 9 * 4, 6);
    design.sizeOf(id).forEach((s, i) => expect(s).toBeCloseTo([20, 20, 4][i], 4));
  });

  it('treats a group of only holes as their union', () => {
    const design = new Design(evaluator, box([2, 2, 2], [0, 0, 0], true), box([2, 2, 2], [5, 0, 0], true));
    expect(design.volume(design.group('group', ids(design)))).toBeCloseTo(16);
  });

  it('reports empty results', () => {
    const design = new Design(evaluator, box([1, 1, 1]), box([1, 1, 1], [50, 0, 0]));
    const { doc, id } = withGroup(design.doc, { op: 'intersect', inputs: ids(design), name: 'Nothing' });
    expect(design.box(id, doc)).toBeNull();
  });

  it('nests and resizes', () => {
    const design = pair();
    const inner = design.group('union', ids(design));
    const cutter = box([4, 4, 20]);
    design.add(cutter);
    const outer = design.group('subtract', [inner, cutter.id]);
    expect(design.volume(outer)).toBeCloseTo(1500 - 160);
    const [x, y, z] = design.body(outer).size;
    design.change(outer, { size: [x * 2, y, z] });
    expect(design.volume(outer)).toBeCloseTo(2 * (1500 - 160), 3);
  });

  it('follows a change to one of its inputs without moving the others', () => {
    const base = box([20, 20, 4]);
    const post = box([4, 4, 10], [0, 0, 7]);
    const design = new Design(evaluator, base, post);
    const id = design.group('union', [base.id, post.id]);
    design.change(id, { position: [100, 50, 20], rotation: [0, 0, 90] });
    const at = (of: string) => {
      const [body] = ungroup(design.doc, id).features.filter((f) => f.id === of) as Body[];
      return body.position;
    };
    const before = at(base.id);
    const { position } = design.body(post.id);
    design.change(post.id, { size: [4, 4, 30], position: [position[0], position[1], position[2] + 10] });
    design.doc = refitGroup(design.doc, id, design.box(id)!);
    expect(design.body(id).size[2]).toBeCloseTo(34);
    expect(design.volume(id)).toBeCloseTo(1600 + 480);
    at(base.id).forEach((v, i) => expect(v).toBeCloseTo(before[i], 3));
  });
});

describe('mirroring', () => {
  const corners = (design: Design, id: string) => {
    const { positions } = design.mesh(id);
    const matrix = bodyMatrix(design.body(id));
    return Array.from({ length: positions.length / 3 }, (_, i) =>
      new Vector3().fromArray(positions, i * 3).applyMatrix4(matrix),
    );
  };

  /** Every vertex of `actual` is a vertex of `expected` and the other way round. */
  const expectSamePoints = (actual: Vector3[], expected: Vector3[]) => {
    for (const [from, to] of [[actual, expected], [expected, actual]]) {
      for (const p of from) expect(Math.min(...to.map((q) => p.distanceTo(q)))).toBeLessThan(1e-3);
    }
  };

  const flipped = (points: Vector3[], axis: number, at: number) =>
    points.map((p) => p.clone().setComponent(axis, 2 * at - p.getComponent(axis)));

  // A lopsided, tilted group: any wrong sign shows up as a moved vertex.
  const lopsided = () => {
    const parts = [box([10, 4, 2]), { ...box([2, 3, 8], [4, 1, 4]), rotation: [20, 35, 50] as Vec3 }];
    const design = new Design(evaluator, ...parts);
    const id = design.group('union', parts.map((p) => p.id));
    design.change(id, { rotation: [15, 25, 40], position: [7, -3, 5] });
    return { design, id, parts: parts.map((p) => p.id) };
  };
  const mirror = (design: Design, id: string, axis: 0 | 1 | 2, at: number) =>
    design.change(id, mirrorBody(design.body(id), axis, at));

  it.each([0, 1, 2] as const)('reflects a rotated body in axis %i', (axis) => {
    const { design, id } = lopsided();
    const [before, size] = [corners(design, id), design.volume(id)];
    mirror(design, id, axis, 2);
    expectSamePoints(corners(design, id), flipped(before, axis, 2));
    expect(design.volume(id)).toBeCloseTo(size, 3);
    expect(meshVolume(design.mesh(id))).toBeCloseTo(size, 2);
    mirror(design, id, axis, 2);
    expectSamePoints(corners(design, id), before);
  });

  it('survives ungrouping', () => {
    const { design, id, parts } = lopsided();
    const plain = lopsided();
    mirror(design, id, 0, 0);
    mirror(design, id, 2, 1);
    design.doc = ungroup(design.doc, id);
    plain.design.doc = ungroup(plain.design.doc, plain.id);
    parts.forEach((part, i) => {
      const expected = corners(plain.design, plain.parts[i]);
      expectSamePoints(corners(design, part), flipped(flipped(expected, 0, 0), 2, 1));
    });
  });
});

describe('rounding every edge', () => {
  it.each(['box', 'cylinder', 'ring', 'cone', 'text'] as const)('%s', (kind) => {
    const body = { ...createPrimitive(kind), size: [20, 20, 10] as Vec3 };
    const amount = kind === 'text' ? 0.3 : 1;
    const change = (style: 'round' | 'flat') => {
      const design = single(body);
      design.round(body.id, amount, 'all', style);
      expect(design.mesh(body.id).problems).toEqual([]);
      design.sizeOf(body.id).forEach((s, i) => expect(s).toBeLessThanOrEqual(body.size[i] + 0.05));
      return design.volume(body.id);
    };
    const [sharp, round, flat] = [volume(body), change('round'), change('flat')];
    expect(Math.max(flat, round)).toBeLessThan(sharp);
    // On square edges a chamfer takes away more; on the sharp rim of a cone a rounding does.
    if (kind !== 'cone') expect(flat).toBeLessThan(round);
  });

  it('never asks for more than the body has room for', () => {
    for (const body of [box([4, 4, 4]), createPrimitive('ring')]) {
      const design = single(body);
      design.round(body.id, 50);
      expect(design.volume(body.id)).toBeGreaterThan(0);
    }
  });

  it('works on groups', () => {
    const design = new Design(evaluator, box([10, 10, 10]), box([10, 10, 10], [5, 0, 0]));
    const id = design.group('union', design.doc.features.map((f) => f.id));
    design.round(id, 1);
    expect(design.mesh(id).problems).toEqual([]);
    expect(design.volume(id)).toBeLessThan(1500);
  });
});

describe('single edges', () => {
  const RADIUS = 2;
  /** What rounding one straight edge removes. */
  const removed = (length: number) => (1 - Math.PI / 4) * RADIUS ** 2 * length;

  /** A plate with a hole in it, and the plate's top right edge. */
  const plate = () => {
    const base = box([40, 20, 10]);
    const drill: Body = { ...createPrimitive('cylinder', [0, 0, 0]), size: [8, 8, 30], hole: true };
    const design = new Design(evaluator, base, drill);
    const id = design.group('group', [base.id, drill.id]);
    const edge = { faces: [`${base.id}/right`, `${base.id}/top`] };
    return { design, id, base: base.id, drill: drill.id, edge, bore: Math.PI * 16 * 10 };
  };

  it('offers each edge of a box once, each with its own name', () => {
    const body = box([10, 10, 10]);
    const { edges } = single(body).mesh(body.id).exact!;
    const names = edges.map((e) => e.ref!.faces.join('|'));
    expect(new Set(names).size).toBe(12);
  });

  it('keeps to its edge when the body changes size', () => {
    const { design, id, base, edge, bore } = plate();
    design.round(id, RADIUS, [edge]);
    expect(design.volume(id)).toBeCloseTo(8000 - bore - removed(20), 3);
    design.change(base, { size: [60, 30, 10] });
    expect(design.mesh(id).problems).toEqual([]);
    expect(design.volume(id)).toBeCloseTo(18000 - bore - removed(30), 3);
  });

  it('keeps to its edge when an earlier cut splits it', () => {
    const { design, id, base, drill, edge, bore } = plate();
    const notch = { ...box([10, 6, 30], [20, 0, 0]), hole: true };
    design.add(notch);
    design.change(id, { inputs: [base, drill, notch.id] } as Partial<Body>);
    design.round(id, RADIUS, [edge]);
    expect(design.mesh(id).problems).toEqual([]);
    expect(design.volume(id)).toBeCloseTo(8000 - bore - 5 * 6 * 10 - removed(14), 3);
  });

  it('says so when its edge is gone, and shows the body without it', () => {
    const { design, id, bore } = plate();
    const feature = design.round(id, RADIUS, [{ faces: ['nothing', 'nowhere'] }]);
    const { problems } = design.mesh(id);
    expect(problems).toEqual([{ featureId: feature, message: expect.stringContaining('no longer exists') }]);
    expect(design.volume(id)).toBeCloseTo(8000 - bore, 3);
  });

  it('says so when there is no room', () => {
    const { design, id, edge } = plate();
    design.round(id, 500, [edge]);
    expect(design.mesh(id).problems[0].message).toContain('no room');
  });

  it('tells apart edges between the same two faces, also when mirrored', () => {
    // A slot right through a block leaves the top in two halves.
    const base = box([40, 20, 10]);
    const slot = { ...box([10, 40, 6], [5, 0, 5]), hole: true };
    const design = new Design(evaluator, base, slot);
    const id = design.group('group', [base.id, slot.id]);
    const find = () =>
      design.mesh(id).exact!.edges.filter(
        ({ ref }) => ref?.faces.join() === [`${base.id}/front`, `${base.id}/top`].join(),
      );
    expect(find()).toHaveLength(2);
    const longest = () =>
      find().map(({ ref, points }) => ({ ref: ref!, length: Math.abs(points[0] - points[points.length - 3]) }))
        .sort((a, b) => b.length - a.length)[0];
    const plain = design.volume(id);
    for (const mirror of [[false, false, false], [true, false, false]] as const) {
      const before = design.doc;
      design.change(id, { mirror: [...mirror] });
      const { ref, length } = longest();
      expect(length).toBeCloseTo(20);
      design.round(id, RADIUS, [ref]);
      expect(design.volume(id)).toBeCloseTo(plain - removed(20), 3);
      design.doc = before;
    }
  });
});

describe('imported meshes', () => {
  const imported = (design: Design, size: Vec3): string => {
    const source = box(size);
    const { positions, indices } = single(source).mesh(source.id);
    design.doc = { ...design.doc, assets: { a: { positions, indices } } };
    const body: Body = { ...box(size), kind: 'mesh', assetId: 'a' };
    design.add(body);
    return body.id;
  };

  it('combine with exact bodies', () => {
    const drill: Body = { ...createPrimitive('cylinder', [0, 0, 0]), size: [6, 6, 10], hole: true };
    const design = new Design(evaluator, drill);
    const id = design.group('group', [imported(design, [20, 20, 4]), drill.id]);
    expect(Math.abs(design.volume(id) - (1600 - Math.PI * 36))).toBeLessThan(1);
    expect(design.mesh(id).exact).toBeUndefined();
  });

  it('can have all edges rounded, but not single ones', () => {
    const design = new Design(evaluator);
    const id = imported(design, [10, 10, 10]);
    design.round(id, 1);
    expect(design.volume(id)).toBeLessThan(1000);
    design.round(id, 1, [{ faces: ['a', 'b'] }]);
    expect(design.mesh(id).problems).toHaveLength(1);
  });

  it('cannot be put in a STEP file', () => {
    const design = new Design(evaluator);
    const body = design.body(imported(design, [10, 10, 10]));
    const bodies = [{ recipe: { body, changes: [], inputs: [] }, name: 'Scan', color: '#ff0000' }];
    expect(() => evaluator.step(bodies, design.doc.assets)).toThrow(/"Scan" contains an imported mesh/);
  });
});

it('writes named exact bodies to STEP', () => {
  const body: Body = { ...createPrimitive('cylinder', [5, 6, 7]), name: 'Post' };
  const text = evaluator.step([{ recipe: { body, changes: [], inputs: [] }, name: 'Post', color: body.color }], {});
  expect(text).toContain('CYLINDRICAL_SURFACE');
  expect(text).toContain("'Post'");
  const { occt } = kernels;
  const { xmin, ymin, zmin } = occt.getBoundingBox(occt.importStep(text));
  [xmin, ymin, zmin].forEach((v, i) => expect(v).toBeCloseTo([-5, -4, -3][i], 4));
});

it('knows the true bounds of round shapes, also when turned', () => {
  const ball: Body = { ...createPrimitive('sphere', [5, 0, 0]), rotation: [30, 20, 10] };
  const { min, max } = evaluator.bounds(recipeFor(new Design(evaluator, ball).doc, ball.id), {});
  [-5, -10, -10].forEach((v, i) => expect(min[i]).toBeCloseTo(v, 4));
  [15, 10, 10].forEach((v, i) => expect(max[i]).toBeCloseTo(v, 4));
});

it.each(['bearing-bracket', 'robot'])('opens the example %s without problems', async (name) => {
  const { doc } = deserialize(await readFile(`examples/${name}.knubbel.json`, 'utf8'));
  for (const body of visibleBodies(doc)) {
    const mesh = evaluator.mesh(recipeFor(doc, body.id), doc.assets);
    expect(mesh.problems).toEqual([]);
    expect(meshVolume(mesh)).toBeGreaterThan(0);
  }
});

it('does not pile up shapes in the kernel', () => {
  const design = new Design(new Evaluator(kernels, 6), box([10, 10, 10]));
  const [{ id }] = design.doc.features;
  design.round(id, 1);
  const resize = (steps: number, from: number) => {
    for (let i = 0; i < steps; i++) {
      design.change(id, { size: [from + i, 10, 10] });
      design.mesh(id);
    }
    return kernels.occt.shapeCount;
  };
  const filled = resize(10, 10);
  expect(resize(10, 30)).toBe(filled);
});
