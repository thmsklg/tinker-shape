import type { ManifoldToplevel } from 'manifold-3d';
import type { Mesh, OcctKernel, ShapeHandle } from 'occt-wasm';
import type { Font } from 'opentype.js';
import { Matrix4 } from 'three';
import { maxEdgeAmount } from '../document/edges';
import { recipeKey, type Recipe } from '../document/features';
import { threadProblem } from '../document/threads';
import type { EdgeShape } from '../document/usedEdges';
import type { FlatFace } from '../document/settle';
import { bodyMatrix } from '../document/transform';
import type {
  Body, Box, EdgeFeature, EdgeRef, FaceRef, GroupOp, MeshAsset, ShapeChange, Vec3,
} from '../document/types';
import { edgeRefs, edgeShape, findEdges, realEdges, sharpEdges } from './exact/edges';
import { faceRefs, findFaces, flatness } from './exact/faces';
import { centred, raw } from './exact/made';
import { primitive } from './exact/primitives';
import {
  changeEdges, cut, exact, flip, fuse, hollow, intersect, isEmpty, place, stretch, tilt, type ExactSolid,
} from './exact/solid';
import {
  cutMeshes, fuseMeshes, importedMesh, intersectMeshes, meshData, meshToManifold, placeMesh,
  roundMesh, scaleMesh, type MeshSolid,
} from './mesh';

export interface Kernels {
  occt: OcctKernel;
  manifold: ManifoldToplevel;
  font: Font;
}

type Assets = Record<string, MeshAsset>;

/** What a solid is made of: exact surfaces wherever possible, triangles if an import is involved. */
type Solid = ExactSolid | MeshSolid;

/** A feature that could not be applied. The body is shown without it. */
export interface Problem {
  featureId: string;
  message: string;
}

interface Built {
  solid: Solid;
  problems: Problem[];
}

/** An edge as a line on screen. Only one that can be rounded has a `ref`. */
export interface EdgeLine {
  /** x, y, z of both ends of every piece. */
  points: Float32Array;
  ref?: EdgeRef;
}

export interface BodyMesh extends MeshAsset {
  problems: Problem[];
  /** Only for exact solids; triangle meshes have neither true normals nor known edges. */
  exact?: { normals: Float32Array; edges: EdgeLine[]; faces: FaceArea[] };
}

/** The triangles that show one face, and where it lies if it is flat. */
export interface FaceArea {
  ref: FaceRef;
  first: number;
  count: number;
  flat?: FlatFace;
}

export interface Bounds {
  min: number[];
  max: number[];
}

export interface NamedRecipe {
  recipe: Recipe;
  name: string;
  color: string;
}

/** Curves are drawn at most this far from their true shape (mm), and never coarser than the angle. */
const PRECISION = { linearDeflection: 0.02, angularDeflection: 0.2 };

const CACHE_LIMIT = 300;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Builds bodies from their recipes. Each step is kept, so a change rebuilds only what follows it. */
export class Evaluator {
  private cache = new Map<string, Built>();

  constructor(
    private kernels: Kernels,
    private cacheLimit = CACHE_LIMIT,
  ) {}

  mesh(recipe: Recipe, assets: Assets): BodyMesh {
    return this.request(() => {
      const { solid, problems } = this.body(recipe, assets);
      if (solid.kind === 'mesh') return { ...meshData(solid), problems };
      return { ...this.tessellate(solid, recipe.body.mirror), problems };
    });
  }

  /**
   * The box around what a body is made from, before it is centred and stretched: for a group among
   * its inputs, else in its first sketch. Null if nothing is left.
   */
  box(recipe: Recipe, assets: Assets): Box | null {
    return this.request(() => {
      const { body } = recipe;
      const { solid } = body.kind === 'group' ? this.combined(recipe, assets) : this.raw(recipe);
      const { min, max } = this.boundsOf(solid);
      if (min.some((v, i) => v >= max[i])) return null;
      return {
        center: min.map((v, i) => (v + max[i]) / 2) as Vec3,
        size: min.map((v, i) => max[i] - v) as Vec3,
      };
    });
  }

  /** A flat face in its body's coordinates, or null if it is curved. */
  face(recipe: Recipe, ref: FaceRef, assets: Assets): FlatFace | null {
    return this.request(() => {
      const { solid } = this.body(recipe, assets);
      if (solid.kind === 'mesh') return null;
      const { occt } = this.kernels;
      const from = occt.checkpoint();
      try {
        const [face] = findFaces(occt, solid, [unmirrored(ref, recipe.body.mirror)]);
        return flatness(occt, occt.getSubShapes(solid.shape, 'face')[face]) ?? null;
      } finally {
        occt.releaseSince(from);
      }
    });
  }

  /** An edge in its body's coordinates, or null if it is neither straight nor round. */
  edge(recipe: Recipe, ref: EdgeRef, assets: Assets): EdgeShape | null {
    return this.request(() => {
      const { solid } = this.body(recipe, assets);
      if (solid.kind === 'mesh') return null;
      const { occt } = this.kernels;
      const from = occt.checkpoint();
      try {
        const found = findEdges(occt, solid, [unmirrored(ref, recipe.body.mirror)]);
        return found.length === 1 ? edgeShape(occt, found[0].handle) : null;
      } finally {
        occt.releaseSince(from);
      }
    });
  }

  /** The box around a body where it stands. True to its surfaces, which triangles only approach. */
  bounds(recipe: Recipe, assets: Assets): Bounds {
    return this.request(() => {
      const { solid } = this.body(recipe, assets);
      const matrix = bodyMatrix(recipe.body);
      if (solid.kind === 'mesh') {
        const placed = placeMesh(solid, matrix);
        try {
          return this.boundsOf(placed);
        } finally {
          placed.manifold.delete();
        }
      }
      const { occt } = this.kernels;
      const from = occt.checkpoint();
      try {
        return this.boundsOf(place(occt, solid, matrix));
      } finally {
        occt.releaseSince(from);
      }
    });
  }

  volume(recipe: Recipe, assets: Assets = {}): number {
    return this.request(() => {
      const { solid } = this.body(recipe, assets);
      return solid.kind === 'mesh'
        ? solid.manifold.volume()
        : this.kernels.occt.getVolume(solid.shape);
    });
  }

  isWatertight(asset: MeshAsset): boolean {
    try {
      meshToManifold(this.kernels.manifold, asset).delete();
      return true;
    } catch {
      return false;
    }
  }

  /** A STEP file with every body in its place. */
  step(bodies: NamedRecipe[], assets: Assets): string {
    const { occt } = this.kernels;
    return this.request(() => {
      const file = occt.createXCAFDocument();
      try {
        for (const { recipe, name, color } of bodies) {
          const { solid } = this.body(recipe, assets);
          if (solid.kind === 'mesh') {
            throw new Error(`"${name}" contains an imported mesh, which STEP cannot hold`);
          }
          const { shape } = place(occt, solid, bodyMatrix(recipe.body));
          const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
          file.addShape(shape, { name, color: rgb as Vec3 });
        }
        return file.exportSTEP();
      } finally {
        file.close();
      }
    });
  }

  // ---- memory -------------------------------------------------------------

  /** Frees everything `run` made in the exact kernel, except the shape it returns. */
  private scoped<T>(run: () => T): T {
    const { occt } = this.kernels;
    const from = occt.checkpoint();
    let kept: unknown;
    try {
      const result = run();
      kept = (result as Partial<ExactSolid>).shape;
      return result;
    } finally {
      const to = occt.checkpoint();
      for (let id = from; id < to; id++) if (id !== kept) occt.release(id as ShapeHandle);
    }
  }

  /** Runs one request, then drops the results that have not been used for longest. */
  private request<T>(run: () => T): T {
    try {
      return run();
    } finally {
      for (const [key, { solid }] of this.cache) {
        if (this.cache.size <= this.cacheLimit) break;
        this.cache.delete(key);
        // An unchanged solid can be the result of more than one step.
        if ([...this.cache.values()].some((other) => other.solid === solid)) continue;
        if (solid.kind === 'mesh') solid.manifold.delete();
        else this.kernels.occt.release(solid.shape);
      }
    }
  }

  private cached(key: string, run: () => Built): Built {
    const built = this.cache.get(key) ?? run();
    // Moved to the end, which is what makes the first entries the oldest.
    this.cache.delete(key);
    this.cache.set(key, built);
    return built;
  }

  // ---- building -----------------------------------------------------------

  /** A body in its own coordinates: centred on the origin, without position or rotation. */
  private body(recipe: Recipe, assets: Assets): Built {
    const { mirror, ...body } = recipe.body;
    if (!mirror?.some(Boolean)) return this.unmirrored({ ...recipe, body }, assets);
    return this.cached(recipeKey(recipe), () => {
      const { solid, problems } = this.unmirrored({ ...recipe, body }, assets);
      return { solid: this.mirrored(solid, mirror), problems };
    });
  }

  private unmirrored(recipe: Recipe, assets: Assets): Built {
    return this.cached(recipeKey(recipe), () => {
      const feature = recipe.changes.at(-1);
      if (!feature) return this.unchanged(recipe, assets);
      const before = this.unmirrored({ ...recipe, changes: recipe.changes.slice(0, -1) }, assets);
      try {
        return { ...before, solid: this.changed(before.solid, feature, recipe.body) };
      } catch (error) {
        const problem = { featureId: feature.id, message: messageOf(error) };
        return { ...before, problems: [...before.problems, problem] };
      }
    });
  }

  /** What the sketches of a body make, where they make it. */
  private raw({ body, sections, axis, path }: Recipe): Built {
    const { size, ...made } = body as Body & { box?: Box };
    delete made.box;
    // How much it is stretched or moved afterwards does not change what is made.
    const recipe = {
      body: { ...made, size: body.kind === 'extrude' ? size : [1, 1, 1] }, changes: [], inputs: [], sections, axis, path,
    } as Recipe;
    return this.cached(`raw ${recipeKey(recipe)}`, () => ({
      solid: this.scoped(() => raw(this.kernels.occt, recipe)), problems: [],
    }));
  }

  private unchanged(recipe: Recipe, assets: Assets): Built {
    const { body } = recipe;
    const { occt, manifold, font } = this.kernels;
    if (body.kind === 'mesh') {
      return { solid: importedMesh(manifold, assets[body.assetId], body.size), problems: [] };
    }
    if ('sketch' in body) {
      const { solid, problems } = this.raw(recipe);
      return { solid: this.scoped(() => centred(occt, recipe, solid as ExactSolid)), problems };
    }
    if (body.kind !== 'group') {
      const problem = body.kind === 'thread' || body.kind === 'nut' ? threadProblem(body) : undefined;
      return {
        solid: this.scoped(() => primitive(occt, font, body)),
        problems: problem ? [{ featureId: body.id, message: problem }] : [],
      };
    }
    const { solid, problems } = this.combined(recipe, assets);
    const factor = body.size.map((s, i) => s / body.naturalSize[i]) as Vec3;
    if (factor.every((f) => f === 1)) return { solid, problems };
    return {
      solid:
        solid.kind === 'mesh'
          ? scaleMesh(solid, factor)
          : this.scoped(() => stretch(occt, solid, factor)),
      problems,
    };
  }

  private combined({ body, inputs, copies }: Recipe, assets: Assets): Built {
    if (body.kind !== 'group') throw new Error('this is not a group');
    const { op } = body;
    const key = [op, copies, ...inputs.flatMap((r) => [
      recipeKey(r), r.body.position, r.body.rotation, r.body.hole,
    ])];
    return this.cached(JSON.stringify(key), () => {
      const built = inputs.map((input) => this.body(input, assets));
      let solids = built.map((b) => b.solid);
      let matrices = inputs.map((r) => bodyMatrix(r.body));
      const holes = inputs.map((r) => r.body.hole);
      if (copies) {
        const [solid] = solids;
        const [at] = matrices;
        solids = copies.map((_, i) => copyOf(solid, i));
        matrices = copies.map((m) => new Matrix4().fromArray(m).multiply(at));
      }
      return {
        solid: solids.every((s) => s.kind === 'exact')
          ? this.combineExact(op, solids, matrices, holes)
          : this.combineMeshes(op, solids, matrices, holes),
        problems: built.flatMap((b) => b.problems),
      };
    });
  }

  private combineExact(
    op: GroupOp,
    solids: ExactSolid[],
    matrices: ReturnType<typeof bodyMatrix>[],
    holes: boolean[],
  ): ExactSolid {
    const { occt } = this.kernels;
    return this.scoped(() => {
      const placed = solids.map((solid, i) => place(occt, solid, matrices[i]));
      return combine(op, placed, holes, {
        fuse: (list) => fuse(occt, list),
        cut: (solid, tools) => cut(occt, solid, tools),
        intersect: (list) => intersect(occt, list),
      });
    });
  }

  private combineMeshes(
    op: GroupOp,
    solids: Solid[],
    matrices: ReturnType<typeof bodyMatrix>[],
    holes: boolean[],
  ): MeshSolid {
    const { manifold } = this.kernels;
    const placed = solids.map((solid, i) => {
      const mesh = this.asMesh(solid);
      const result = placeMesh(mesh, matrices[i]);
      if (mesh !== solid) mesh.manifold.delete();
      return result;
    });
    const steps: MeshSolid[] = [];
    const step = (solid: MeshSolid) => {
      steps.push(solid);
      return solid;
    };
    let result: MeshSolid | undefined;
    try {
      result = combine(op, placed, holes, {
        fuse: (list) => (list.length > 1 ? step(fuseMeshes(manifold, list)) : list[0]),
        cut: (solid, tools) => (tools.length ? step(cutMeshes(manifold, solid, tools)) : solid),
        intersect: (list) => step(intersectMeshes(manifold, list)),
      });
      return result;
    } finally {
      for (const solid of [...placed, ...steps]) if (solid !== result) solid.manifold.delete();
    }
  }

  private changed(solid: Solid, feature: ShapeChange, body: Body): Solid {
    if (feature.kind === 'edges') return this.withEdges(solid, feature, body);
    if (solid.kind === 'mesh') throw new Error('an imported mesh has no faces to do this with');
    const { occt } = this.kernels;
    const { id, kind } = feature;
    return this.scoped(() => {
      const faces = new Set(findFaces(occt, solid, feature.faces));
      if (!faces.size) throw new Error('no face has been picked');
      const handles = occt.getSubShapes(solid.shape, 'face');
      const neutral = kind === 'draft' && flatness(occt, handles[findFaces(occt, solid, [feature.neutral])[0]]);
      if (kind === 'draft' && !neutral) throw new Error('the face that keeps its size has to be flat');
      try {
        const result =
          kind === 'shell'
            ? hollow(occt, solid, faces, { feature: id, thickness: feature.thickness })
            : tilt(occt, solid, faces, { feature: id, degrees: feature.angle, neutral: neutral as FlatFace });
        if (occt.isValid(result.shape) && !isEmpty(occt, result)) return result;
      } catch {
        // Reported below in words that help; the kernel's own message names internals.
      }
      throw new Error(
        kind === 'shell'
          ? `there is no room for walls of ${feature.thickness} mm`
          : `these faces cannot be tilted by ${feature.angle}°`,
      );
    });
  }

  private withEdges(solid: Solid, feature: EdgeFeature, body: Body): Solid {
    const { occt, manifold } = this.kernels;
    const { edges, style, id } = feature;
    const room = maxEdgeAmount(body);
    const amount = edges === 'all' ? Math.min(feature.amount, room) : feature.amount;
    if (solid.kind === 'mesh') {
      if (edges !== 'all') throw new Error('single edges of an imported mesh cannot be rounded');
      return roundMesh(manifold, solid, amount, style);
    }
    return this.scoped(() => {
      const found = edges === 'all' ? sharpEdges(occt, solid) : findEdges(occt, solid, edges);
      const selected = new Set(found.map((e) => e.index));
      try {
        const result = changeEdges(occt, solid, selected, {
          feature: id,
          amount,
          flat: style === 'flat',
        });
        if (occt.isValid(result.shape)) return result;
      } catch {
        // Reported below in words that help; the kernel's own message names internals.
      }
      throw new Error(`there is no room for ${amount} mm on these edges`);
    });
  }

  private mirrored(solid: Solid, mirror: NonNullable<Body['mirror']>): Solid {
    if (solid.kind === 'mesh') {
      return scaleMesh(solid, mirror.map((flipped) => (flipped ? -1 : 1)) as Vec3);
    }
    return this.scoped(() =>
      [0, 1, 2].reduce((s, axis) => (mirror[axis] ? flip(this.kernels.occt, s, axis) : s), solid),
    );
  }

  // ---- results ------------------------------------------------------------

  private boundsOf(solid: Solid): Bounds {
    const { occt } = this.kernels;
    if (solid.kind === 'mesh') {
      return solid.manifold.isEmpty() ? { min: [0], max: [0] } : solid.manifold.boundingBox();
    }
    if (isEmpty(occt, solid)) return { min: [0], max: [0] };
    const box = occt.getBoundingBox(solid.shape);
    return { min: [box.xmin, box.ymin, box.zmin], max: [box.xmax, box.ymax, box.zmax] };
  }

  private asMesh(solid: Solid): MeshSolid {
    if (solid.kind === 'mesh') return solid;
    const { positions, indices } = this.kernels.occt.meshShape(solid.shape, PRECISION);
    return { kind: 'mesh', manifold: meshToManifold(this.kernels.manifold, { positions, indices }) };
  }

  private tessellate(solid: ExactSolid, mirror: Body['mirror']): Omit<BodyMesh, 'problems'> {
    const { occt } = this.kernels;
    const from = occt.checkpoint();
    try {
      const mesh = occt.meshShape(solid.shape, PRECISION);
      const { positions, normals, indices } = mesh;
      const faces = this.faceAreas(solid, mirror, mesh);
      return { positions, indices, exact: { normals, edges: this.edgeLines(solid, mirror), faces } };
    } finally {
      occt.releaseSince(from);
    }
  }

  private faceAreas(
    solid: ExactSolid,
    mirror: Body['mirror'],
    { faceGroups = new Int32Array(), faceGroupsIndexed = new Int32Array() }: Mesh,
  ): FaceArea[] {
    const { occt } = this.kernels;
    const handles = occt.getSubShapes(solid.shape, 'face');
    const refs = faceRefs(occt, solid).map((ref) => unmirrored(ref, mirror));
    return Array.from(faceGroupsIndexed, (face, group): FaceArea => {
      // Counted in corners, three to a triangle.
      const [first, count] = Array.from(faceGroups.slice(group * 3, group * 3 + 2), (n) => n / 3);
      const flat = flatness(occt, handles[face]);
      return { ref: refs[face], first, count, ...(flat && { flat }) };
    });
  }

  private edgeLines(solid: ExactSolid, mirror: Body['mirror']): EdgeLine[] {
    const { occt } = this.kernels;
    const lines = occt.wireframe(solid.shape, { source: 'triangulation' });
    const sharp = sharpEdges(occt, solid);
    // Edge features apply before mirroring, so places are given as they were then.
    const refs = edgeRefs(occt, solid, sharp).map((ref) => unmirrored(ref, mirror));
    const refOf = new Map(sharp.map((edge, i) => [edge.index, refs[i]]));
    const real = new Set(realEdges(occt, solid).map((edge) => edge.index));

    return Array.from(lines.edgeGroupsIndexed).flatMap((index, group) => {
      if (!real.has(index)) return [];
      // Both are counted in numbers, three to a point.
      const [start, length] = lines.edgeGroups.slice(group * 3, group * 3 + 2);
      const line = lines.points.subarray(start, start + length);
      const points = new Float32Array(Math.max(length - 3, 0) * 2);
      for (let i = 0; i < length - 3; i += 3) points.set(line.subarray(i, i + 6), i * 2);
      return [{ points, ref: refOf.get(index) }];
    });
  }
}

/** Where something was before its body was mirrored, as that comes after all other changes. */
const unmirrored = <R extends { at?: Vec3 }>(ref: R, mirror: Body['mirror']): R => ({
  ...ref,
  ...(ref.at && { at: ref.at.map((v, i) => (mirror?.[i] ? 1 - v : v)) as Vec3 }),
});

/** A solid again, its faces told apart from those of the first. */
const copyOf = (solid: Solid, index: number): Solid =>
  solid.kind === 'mesh' || !index
    ? solid
    : exact(solid.shape, solid.faces.map((names) => names.map((name) => `${name}*${index}`)));

/** What each kind of group does, whichever kernel does the work. */
function combine<S>(
  op: GroupOp,
  solids: S[],
  holes: boolean[],
  { fuse, cut, intersect }: {
    fuse(solids: S[]): S;
    cut(solid: S, tools: S[]): S;
    intersect(solids: S[]): S;
  },
): S {
  if (op === 'intersect') return intersect(solids);
  if (op === 'subtract') return cut(solids[0], solids.slice(1));
  if (op === 'union' || op === 'pattern') return fuse(solids);
  const solid = solids.filter((_, i) => !holes[i]);
  const hole = solids.filter((_, i) => holes[i]);
  // A group made only of holes is itself a hole, shaped like their union.
  return solid.length ? cut(fuse(solid), hole) : fuse(hole);
}
