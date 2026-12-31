import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { Matrix4 } from 'three';
import type { EdgeStyle, MeshAsset, Vec3 } from '../document/types';

/** Solids made of triangles: imported models, and anything they are combined with. */
export interface MeshSolid {
  kind: 'mesh';
  manifold: Manifold;
}

/** Facets across a rounded edge. This method gets slow quickly with more. */
const ROUND_STEPS = 3;

/** Tracks WASM objects so they can all be freed after an operation. */
type Track = <T extends { delete(): void }>(object: T) => T;

/** Frees everything tracked while `build` runs, except what it returns. */
function build(run: (track: Track) => Manifold): MeshSolid {
  const objects = new Set<{ delete(): void }>();
  let result: Manifold | undefined;
  try {
    result = run((object) => {
      objects.add(object);
      return object;
    });
    return { kind: 'mesh', manifold: result };
  } finally {
    for (const object of objects) if (object !== result) object.delete();
  }
}

export function meshToManifold(wasm: ManifoldToplevel, asset: MeshAsset): Manifold {
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(asset.positions),
    triVerts: new Uint32Array(asset.indices),
  });
  return new wasm.Manifold(mesh.merge());
}

/** An imported model, centred and stretched to exactly `size`. */
export const importedMesh = (wasm: ManifoldToplevel, asset: MeshAsset, size: Vec3): MeshSolid =>
  build((track) => {
    const shape = track(meshToManifold(wasm, asset));
    const { min, max } = shape.boundingBox();
    const centred = track(shape.translate(min.map((v, i) => -(v + max[i]) / 2) as Vec3));
    return track(
      centred.scale(size.map((s, i) => (max[i] > min[i] ? s / (max[i] - min[i]) : 1)) as Vec3),
    );
  });

export const placeMesh = ({ manifold }: MeshSolid, matrix: Matrix4): MeshSolid =>
  build((track) => track(manifold.transform(matrix.elements as never)));

export const scaleMesh = ({ manifold }: MeshSolid, factor: Vec3): MeshSolid =>
  build((track) => track(manifold.scale(factor)));

const manifolds = (solids: MeshSolid[]) => solids.map((s) => s.manifold);

export const fuseMeshes = (wasm: ManifoldToplevel, solids: MeshSolid[]): MeshSolid =>
  build((track) => track(wasm.Manifold.union(manifolds(solids))));

export const cutMeshes = (
  wasm: ManifoldToplevel,
  { manifold }: MeshSolid,
  tools: MeshSolid[],
): MeshSolid =>
  build((track) => track(manifold.subtract(track(wasm.Manifold.union(manifolds(tools))))));

export const intersectMeshes = (wasm: ManifoldToplevel, solids: MeshSolid[]): MeshSolid =>
  build((track) => track(wasm.Manifold.intersection(manifolds(solids))));

/** Rounds the outward edges of any solid. Accurate but slow; parts thinner than that vanish. */
export const roundMesh = (
  wasm: ManifoldToplevel,
  { manifold }: MeshSolid,
  amount: number,
  style: EdgeStyle,
): MeshSolid =>
  build((track) => {
    // A sphere with four segments is an octahedron, which gives exactly a flat chamfer.
    const ball = track(wasm.Manifold.sphere(amount, 4 * (style === 'flat' ? 1 : ROUND_STEPS)));
    const rounded = track(track(manifold.minkowskiDifference(ball)).minkowskiSum(ball));
    return rounded.isEmpty() ? track(manifold.translate([0, 0, 0])) : rounded;
  });

export function meshData({ manifold }: MeshSolid): MeshAsset {
  const { vertProperties, triVerts, numProp } = manifold.getMesh();
  const count = vertProperties.length / numProp;
  const positions = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    for (let a = 0; a < 3; a++) positions[v * 3 + a] = vertProperties[v * numProp + a];
  }
  return { positions, indices: new Uint32Array(triVerts) };
}
