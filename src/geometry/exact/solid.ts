import { BooleanOp, JoinType, type EvolutionData, type OcctKernel, type ShapeHandle } from 'occt-wasm';
import { Matrix4, Vector3 } from 'three';
import type { Vec3 } from '../../document/types';

/**
 * Exact solids whose faces have names. Every operation hands the names on to the faces it makes
 * from them, which is what lets a later feature find "the same" edge after an earlier one changed.
 */
export interface ExactSolid {
  kind: 'exact';
  shape: ShapeHandle;
  /**
   * Names per face, in the kernel's face order. Faces that were merged into one carry all their
   * names; parts of a face that was split all carry its name.
   */
  faces: string[][];
}

/** Kernel hashes are taken modulo this. Only the kernel's own bookkeeping uses them. */
const HASH_BOUND = 2 ** 31 - 1;
/** `kind` of a face in the kernel's history lists. */
const FACE = 4;
/** Faces that differ by less than this (radians) become one after a union. */
const COPLANAR = 1e-3;

export const exact = (shape: ShapeHandle, faces: string[][]): ExactSolid => ({
  kind: 'exact',
  shape,
  faces,
});

export const point = ([x, y, z]: Vec3) => ({ x, y, z });
export const vector = ({ x, y, z }: { x: number; y: number; z: number }) => new Vector3(x, y, z);

const faceHashes = (kernel: OcctKernel, solids: ExactSolid[]) =>
  solids.flatMap((s) => kernel.subShapeHashes(s.shape, 'face', HASH_BOUND));

/** Which faces hold each edge, by position. A seam edge has one, an ordinary edge two. */
export function edgeFaces(kernel: OcctKernel, shape: ShapeHandle): number[][] {
  const { offsets, values } = kernel.ancestorsIndexed(shape, 'edge', 'face');
  return Array.from({ length: offsets.length - 1 }, (_, i) =>
    Array.from(values.slice(offsets[i], offsets[i + 1])),
  );
}

/** Walks the kernel's `[input, item, count, kind, position, ...]` lists, keeping only faces. */
function* resultingFaces(list: number[]): Generator<[input: number, item: number, face: number]> {
  for (let i = 0; i < list.length; ) {
    const [input, item, count] = list.slice(i, i + 3);
    i += 3;
    for (let n = 0; n < count; n++, i += 2) if (list[i] === FACE) yield [input, item, list[i + 1]];
  }
}

/** Runs an operation so that the kernel keeps track of what became of each face. */
export const withHistory = (
  kernel: OcctKernel,
  inputs: ExactSolid[],
  run: (hashes: number[], bound: number) => EvolutionData,
): EvolutionData => run(faceHashes(kernel, inputs), HASH_BOUND);

interface Naming {
  /** Names the faces that are new. */
  feature: string;
  /** The name of what an edge was made into, where that is not named after the faces beside it. */
  side?(edge: number, input: number): string | undefined;
  /** The name of what a face was made into, if it was. */
  from?(name: string): string;
}

/** Names the faces of an operation's result. */
export function named(
  kernel: OcctKernel,
  history: EvolutionData,
  inputs: ExactSolid[],
  { feature, side, from }: Naming,
): ExactSolid {
  const names = Array.from(
    { length: kernel.subShapeCount(history.result, 'face') },
    () => new Set<string>(),
  );
  inputs.forEach(({ shape, faces }, i) => {
    kernel.subShapesIndexed(history.result, shape, 'face').forEach((position, face) => {
      if (position >= 0) faces[face].forEach((name) => names[position].add(name));
    });
    const edges = edgeFaces(kernel, shape);
    for (const [input, face, position] of resultingFaces(history.modifiedIndexed)) {
      if (input === i) faces[face].forEach((name) => names[position].add(name));
    }
    for (const [input, face, position] of from ? resultingFaces(history.generatedIndexed) : []) {
      if (input === i) faces[face].forEach((name) => names[position].add(from!(name)));
    }
    for (const [input, edge, position] of resultingFaces(history.edgeGeneratedIndexed)) {
      if (input !== i) continue;
      const name = side?.(edge, input);
      if (name) names[position].add(name);
      if (side) continue;
      const sides = edges[edge].map((face) => faces[face][0]).sort();
      names[position].add(`${feature}(${sides.join('|')})`);
    }
  });
  for (const position of history.firstShapeIndexed) names[position]?.add(`${feature}/start`);
  for (const position of history.lastShapeIndexed) names[position]?.add(`${feature}/end`);
  return exact(
    history.result,
    // What is left are the patches where several rounded edges meet at a corner.
    names.map((set) => (set.size ? [...set].sort() : [`${feature}/corner`])),
  );
}

function boolean(
  kernel: OcctKernel,
  op: BooleanOp,
  args: ExactSolid[],
  tools: ExactSolid[],
): ExactSolid {
  const inputs = [...args, ...tools];
  const history = kernel.booleanOp(
    op,
    args.map((s) => s.shape),
    tools.map((s) => s.shape),
    {
      simplifyAngularTolerance: COPLANAR,
      inputFaceHashes: faceHashes(kernel, inputs),
      hashUpperBound: HASH_BOUND,
    },
  );
  return named(kernel, history, inputs, { feature: 'joined' });
}

export const fuse = (kernel: OcctKernel, [first, ...rest]: ExactSolid[]): ExactSolid =>
  rest.length ? boolean(kernel, BooleanOp.Fuse, [first], rest) : first;

export const cut = (kernel: OcctKernel, solid: ExactSolid, tools: ExactSolid[]): ExactSolid =>
  tools.length ? boolean(kernel, BooleanOp.Cut, [solid], tools) : solid;

/** One at a time: the kernel would intersect the first with the union of all the others. */
export const intersect = (kernel: OcctKernel, solids: ExactSolid[]): ExactSolid =>
  solids.reduce((a, b) => boolean(kernel, BooleanOp.Common, [a], [b]));

export const isEmpty = (kernel: OcctKernel, { shape }: ExactSolid): boolean =>
  kernel.subShapeCount(shape, 'solid') === 0;

// Moving, stretching and mirroring keep the kernel's face order, so the names stay valid.

/** The first three rows of a matrix, row by row, as the kernel takes them. */
export const rows = ({ elements: e }: Matrix4) =>
  [0, 1, 2].flatMap((row) => [0, 1, 2, 3].map((column) => e[column * 4 + row]));

export function place(kernel: OcctKernel, solid: ExactSolid, matrix: Matrix4): ExactSolid {
  if (matrix.determinant() > 0) return exact(kernel.transform(solid.shape, rows(matrix)), solid.faces);
  // The kernel mirrors on its own, and turns what comes out of that.
  const flipped = matrix.clone().multiply(new Matrix4().makeScale(-1, 1, 1));
  return place(kernel, flip(kernel, solid, 0), flipped);
}

export function stretch(kernel: OcctKernel, solid: ExactSolid, factor: Vec3): ExactSolid {
  if (factor.every((f) => f === 1)) return solid;
  const [x, y, z] = factor;
  // An even scale keeps cylinders cylinders; an uneven one turns every face into a spline.
  const shape =
    x === y && y === z
      ? kernel.scale(solid.shape, point([0, 0, 0]), x)
      : kernel.generalTransform(solid.shape, [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]);
  return exact(shape, solid.faces);
}

export const flip = (kernel: OcctKernel, solid: ExactSolid, axis: number): ExactSolid =>
  exact(
    kernel.mirror(
      solid.shape,
      point([0, 0, 0]),
      point([0, 1, 2].map((i) => (i === axis ? 1 : 0)) as Vec3),
    ),
    solid.faces,
  );

/**
 * Changes each separate solid on its own, since the kernel takes only one at a time. `change` gets
 * the chosen faces or edges of it; a solid without any stays as it is.
 */
function perSolid(
  kernel: OcctKernel,
  solid: ExactSolid,
  kind: 'face' | 'edge',
  selected: Set<number>,
  change: (part: ExactSolid, chosen: ShapeHandle[]) => ExactSolid,
): ExactSolid {
  const parts = kernel.getSubShapes(solid.shape, 'solid').map((shape) => {
    const faces = kernel.subShapesIndexed(solid.shape, shape, 'face').map((i) => solid.faces[i]);
    const part = exact(shape, faces);
    const positions = kernel.subShapesIndexed(solid.shape, shape, kind);
    const chosen = kernel.getSubShapes(shape, kind).filter((_, i) => selected.has(positions[i]));
    return chosen.length ? change(part, chosen) : part;
  });
  if (parts.length === 1) return parts[0];
  return exact(
    kernel.makeCompound(parts.map((p) => p.shape)),
    parts.flatMap((p) => p.faces),
  );
}

/** Rounds or chamfers edges, given by their positions. */
export const changeEdges = (
  kernel: OcctKernel,
  solid: ExactSolid,
  selected: Set<number>,
  { feature, amount, flat }: { feature: string; amount: number; flat: boolean },
): ExactSolid =>
  perSolid(kernel, solid, 'edge', selected, (part, edges) => {
    const change = flat ? kernel.chamferWithHistory : kernel.filletWithHistory;
    const history = withHistory(kernel, [part], (hashes, bound) =>
      change.call(kernel, part.shape, edges, amount, hashes, bound),
    );
    return named(kernel, history, [part], { feature });
  });

/** How precisely hollow shapes are worked out (mm). */
const PRECISE = 1e-6;

/** Hollows a solid out, open at the given faces. The walls grow inwards, so it keeps its size. */
export const hollow = (
  kernel: OcctKernel,
  solid: ExactSolid,
  open: Set<number>,
  { feature, thickness }: { feature: string; thickness: number },
): ExactSolid =>
  perSolid(kernel, solid, 'face', open, (part, faces) => {
    const history = withHistory(kernel, [part], (hashes, bound) =>
      kernel.shellWithHistory(part.shape, faces, thickness, PRECISE, hashes, bound, JoinType.Intersection),
    );
    return named(kernel, history, [part], { feature, from: (name) => `${feature}(${name})` });
  });

/** Tilts faces about where they meet a plane. */
export const tilt = (
  kernel: OcctKernel,
  solid: ExactSolid,
  selected: Set<number>,
  { feature, degrees, neutral }: { feature: string; degrees: number; neutral: { origin: Vec3; normal: Vec3 } },
): ExactSolid =>
  perSolid(kernel, solid, 'face', selected, (part, faces) => {
    // Away from the plane, which faces out of the solid.
    const inwards = point(neutral.normal.map((v) => -v) as Vec3);
    const plane = { origin: point(neutral.origin), normal: inwards };
    const history = withHistory(kernel, [part], (hashes, bound) =>
      kernel.draftWithHistory(part.shape, faces, (degrees * Math.PI) / 180, inwards, hashes, bound, plane),
    );
    return named(kernel, history, [part], { feature });
  });
