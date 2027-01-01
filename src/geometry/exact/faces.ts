import type { OcctKernel, ShapeHandle } from 'occt-wasm';
import type { FaceRef, Vec3 } from '../../document/types';
import { point, vector, type ExactSolid } from './solid';

/** Where a face's middle is inside the bounding box, from 0 to 1 on each axis. */
function relativePlaces(kernel: OcctKernel, { shape }: ExactSolid) {
  const box = kernel.getBoundingBox(shape, { precise: false });
  const low = vector({ x: box.xmin, y: box.ymin, z: box.zmin });
  const size = vector({ x: box.xmax, y: box.ymax, z: box.zmax }).sub(low);
  return (face: ShapeHandle) =>
    vector(kernel.getSurfaceCenterOfMass(face)).sub(low).divide(size).toArray() as Vec3;
}

/** A lasting name for each face, in the kernel's order. */
export function faceRefs(kernel: OcctKernel, solid: ExactSolid): FaceRef[] {
  const handles = kernel.getSubShapes(solid.shape, 'face');
  const place = relativePlaces(kernel, solid);
  const names = solid.faces.map(([name]) => name);
  return names.map((name, i) =>
    names.indexOf(name) === names.lastIndexOf(name) ? { name } : { name, at: place(handles[i]) },
  );
}

/** Positions of the faces these mean now. Throws rather than guesses if one is gone. */
export function findFaces(kernel: OcctKernel, solid: ExactSolid, refs: FaceRef[]): number[] {
  const handles = kernel.getSubShapes(solid.shape, 'face');
  const place = relativePlaces(kernel, solid);
  return refs.flatMap(({ name, at }) => {
    const matches = solid.faces.flatMap((names, i) => (names.includes(name) ? [i] : []));
    if (!matches.length) throw new Error('a face it was made for no longer exists');
    // A face that has been split since gives all its parts.
    if (!at || matches.length === 1) return matches;
    const wanted = vector(point(at));
    const gap = (i: number) => wanted.distanceTo(vector(point(place(handles[i]))));
    return [matches.reduce((a, b) => (gap(b) < gap(a) ? b : a))];
  });
}

/** The plane a face lies in, facing out of the solid. Undefined if it is curved. */
export function flatness(kernel: OcctKernel, face: ShapeHandle): { origin: Vec3; normal: Vec3 } | undefined {
  if (kernel.surfaceType(face) !== 'plane') return undefined;
  const at = kernel.getSurfaceCenterOfMass(face);
  const { u, v } = kernel.uvFromPoint(face, at);
  return {
    origin: vector(at).toArray() as Vec3,
    normal: vector(kernel.surfaceNormal(face, u, v)).toArray() as Vec3,
  };
}
