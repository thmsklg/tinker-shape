import type { OcctKernel, ShapeHandle } from 'occt-wasm';
import type { EdgeRef, Vec3 } from '../../document/types';
import type { EdgeShape } from '../../document/usedEdges';
import { edgeFaces, vector, type ExactSolid } from './solid';

/** Faces that meet at less than this angle (degrees) run smoothly into each other. */
const SMOOTH_DEGREES = 5;
const SMOOTH = Math.cos((SMOOTH_DEGREES * Math.PI) / 180);

export interface Edge {
  /** Position in the kernel's order. */
  index: number;
  handle: ShapeHandle;
  /** Positions of the two faces that meet here. */
  faces: [number, number];
}

/** Every edge between two different faces. Seams, where one face meets itself, are left out. */
export function realEdges(kernel: OcctKernel, { shape }: ExactSolid): Edge[] {
  const handles = kernel.getSubShapes(shape, 'edge');
  return edgeFaces(kernel, shape).flatMap((faces, index) =>
    faces.length === 2 ? [{ index, handle: handles[index], faces: faces as [number, number] }] : [],
  );
}

function middle(kernel: OcctKernel, edge: ShapeHandle) {
  const { first, last } = kernel.curveParameters(edge);
  return kernel.curvePointAtParam(edge, (first + last) / 2);
}

/** The edges that can be rounded: those with a real crease. */
export function sharpEdges(kernel: OcctKernel, solid: ExactSolid): Edge[] {
  const faces = kernel.getSubShapes(solid.shape, 'face');
  return realEdges(kernel, solid).filter((edge) => {
    const at = middle(kernel, edge.handle);
    const [a, b] = edge.faces.map((position) => {
      const { u, v } = kernel.uvFromPoint(faces[position], at);
      return vector(kernel.surfaceNormal(faces[position], u, v));
    });
    return Math.abs(a.dot(b)) < SMOOTH;
  });
}

/** Where an edge's middle is inside the bounding box, from 0 to 1 on each axis. */
function relativePlaces(kernel: OcctKernel, solid: ExactSolid) {
  const box = kernel.getBoundingBox(solid.shape, { precise: false });
  const low = vector({ x: box.xmin, y: box.ymin, z: box.zmin });
  const size = vector({ x: box.xmax, y: box.ymax, z: box.zmax }).sub(low);
  return (edge: Edge) =>
    vector(middle(kernel, edge.handle)).sub(low).divide(size).toArray() as Vec3;
}

const between = ({ faces }: ExactSolid, edge: Edge, [a, b]: string[]): boolean => {
  const [left, right] = edge.faces.map((position) => faces[position]);
  return (left.includes(a) && right.includes(b)) || (left.includes(b) && right.includes(a));
};

/** A lasting name for each edge given. */
export function edgeRefs(kernel: OcctKernel, solid: ExactSolid, edges: Edge[]): EdgeRef[] {
  const place = relativePlaces(kernel, solid);
  const names = edges.map((e) => e.faces.map((position) => solid.faces[position][0]).sort());
  const seen = new Map<string, number>();
  for (const name of names) seen.set(name.join('|'), (seen.get(name.join('|')) ?? 0) + 1);
  return edges.map((edge, i) =>
    seen.get(names[i].join('|')) === 1 ? { faces: names[i] } : { faces: names[i], at: place(edge) },
  );
}

/**
 * The edges a reference means now. An edge that has been split since gives all its parts.
 * Throws rather than guesses if the edge is gone.
 */
export function findEdges(kernel: OcctKernel, solid: ExactSolid, refs: EdgeRef[]): Edge[] {
  const edges = realEdges(kernel, solid);
  const place = relativePlaces(kernel, solid);
  return refs.flatMap(({ faces, at }) => {
    const matches = edges.filter((edge) => between(solid, edge, faces));
    if (!matches.length) throw new Error('an edge it was made for no longer exists');
    if (!at || matches.length === 1) return matches;
    const wanted = vector({ x: at[0], y: at[1], z: at[2] });
    const distance = (edge: Edge) => {
      const [x, y, z] = place(edge);
      return wanted.distanceTo(vector({ x, y, z }));
    };
    return [matches.reduce((a, b) => (distance(b) < distance(a) ? b : a))];
  });
}

/** The curve of an edge, if it is straight or round. */
export function edgeShape(kernel: OcctKernel, edge: ShapeHandle): EdgeShape | null {
  const data = kernel.curveData(edge);
  const list = (v: { x: number; y: number; z: number }) => vector(v).toArray() as Vec3;
  const [from, to] = [data.first, data.last].map((t) => list(kernel.curvePointAtParam(edge, t)));
  if (data.kind === 'line') return { kind: 'line', from, to };
  if (data.kind !== 'circle') return null;
  const round = { center: list(data.center), axis: list(data.axis) };
  return kernel.curveIsClosed(edge)
    ? { kind: 'circle', ...round, radius: data.radius }
    : { kind: 'arc', ...round, from, to };
}
