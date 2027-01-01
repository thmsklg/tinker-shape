import { Matrix4, Vector3 } from 'three';
import { bodyBefore, findSketch, recipeFor, type Recipe } from './features';
import { between, curvePoints, placesOf, planeMatrix } from './sketch';
import { bodyMatrix, clean } from './transform';
import type { Curve, Doc, SketchFeature, SketchPoint, UsedEdge, Vec2, Vec3 } from './types';

/**
 * Edges of parts that a sketch uses as its own lines. Such a curve lies where the edge is, seen
 * straight onto the sketch, and cannot be moved there.
 */

/** An edge in its body's coordinates. An arc runs anticlockwise around its axis. */
export type EdgeShape =
  | { kind: 'line'; from: Vec3; to: Vec3 }
  | { kind: 'circle'; center: Vec3; axis: Vec3; radius: number }
  | { kind: 'arc'; center: Vec3; axis: Vec3; from: Vec3; to: Vec3 };

/** The same in the sketch: the places of a curve's points, in their usual order. */
interface Flat {
  kind: Curve['kind'];
  at: Vec2[];
  radius?: number;
}

/** Points closer than this are one (mm). */
const SAME = 1e-3;
/** How closely a round edge has to face the sketch to be round in it. */
const FACING = 1 - 1e-6;

export const isUsed = (sketch: SketchFeature, curve: string) => !!sketch.uses?.some((u) => u.curve === curve);

/** Ids of the points that follow edges, and so cannot be moved. */
export const heldPoints = (sketch: SketchFeature): Set<string> =>
  new Set(sketch.curves.flatMap((c) => (isUsed(sketch, c.id) ? curvePoints(c) : [])));

/**
 * A body as it was when the sketch was drawn, and the way from its coordinates to the sketch's.
 * What was done to it in later steps is left out, as a step never depends on a later one.
 */
export function seenFrom(doc: Doc, sketchId: string, bodyId: string): { recipe: Recipe; matrix: number[] } {
  const index = doc.features.findIndex((f) => f.id === sketchId);
  const then = { ...doc, features: doc.features.slice(0, index + 1) };
  const body = bodyBefore(then, bodyId);
  if (!body) throw new Error('that part is made after this sketch');
  const matrix = planeMatrix(findSketch(then, sketchId)!.plane).invert().multiply(bodyMatrix(body));
  return { recipe: recipeFor(then, bodyId), matrix: matrix.toArray() };
}

/** How an edge looks in a sketch. Throws if it is not a line or a circle there. */
export function flattened(edge: EdgeShape, matrix: number[]): Flat {
  const toSketch = new Matrix4().fromArray(matrix);
  const flat = (place: Vec3): Vec2 => {
    const { x, y } = new Vector3(...place).applyMatrix4(toSketch);
    return [clean(x), clean(y)];
  };
  if (edge.kind === 'line') {
    const at = [flat(edge.from), flat(edge.to)];
    if (between(at[0], at[1]) < SAME) throw new Error('seen from this sketch, that edge is only a point');
    return { kind: 'line', at };
  }
  const { z } = new Vector3(...edge.axis).transformDirection(toSketch);
  if (Math.abs(z) < FACING) throw new Error('a round edge has to lie parallel to the sketch');
  const center = flat(edge.center);
  if (edge.kind === 'circle') return { kind: 'circle', at: [center], radius: clean(edge.radius) };
  const ends = [flat(edge.from), flat(edge.to)];
  return { kind: 'arc', at: [center, ...(z > 0 ? ends : ends.reverse())] };
}

/** Adds an edge to a sketch. Where it meets another used edge, they share the point. */
export function withEdge(sketch: SketchFeature, use: UsedEdge, { kind, at, radius = 0 }: Flat): SketchFeature {
  const places = placesOf(sketch);
  const held = [...heldPoints(sketch)];
  const added: SketchPoint[] = [];
  const ids = at.map((place, i) => {
    // A centre is left alone: it is no end, and circles around one middle can part later.
    const isEnd = kind === 'line' || (kind === 'arc' && i > 0);
    const there = isEnd && held.find((id) => between(places.get(id)!, place) < SAME);
    if (there) return there;
    const id = `${use.curve}-${i}`;
    added.push({ id, at: place });
    return id;
  });
  return {
    ...sketch,
    points: [...sketch.points, ...added],
    curves: [...sketch.curves, curveOf(use.curve, kind, ids, radius)],
    uses: [...(sketch.uses ?? []), use],
  };
}

function curveOf(id: string, kind: Curve['kind'], points: string[], radius: number): Curve {
  if (kind === 'line') return { id, kind, from: points[0], to: points[1] };
  if (kind === 'circle') return { id, kind, center: points[0], radius };
  return { id, kind, center: points[0], from: points[1], to: points[2] };
}

/** Moves used edges to where they are now. Undefined if one has become another kind of curve. */
export function withEdgesAt(sketch: SketchFeature, flats: Map<string, Flat>): SketchFeature | undefined {
  const moved = new Map<string, Vec2>();
  const added: SketchPoint[] = [];
  let fits = true;
  const curves = sketch.curves.map((curve): Curve => {
    const flat = flats.get(curve.id);
    if (!flat) return curve;
    if (flat.kind !== curve.kind) {
      fits = false;
      return curve;
    }
    const ids = curvePoints(curve).map((id, i) => {
      const there = moved.get(id);
      if (!there || between(there, flat.at[i]) < SAME) {
        if (!there) moved.set(id, flat.at[i]);
        return id;
      }
      // Two edges that used to meet here no longer do.
      const own = `${curve.id}-${i}`;
      moved.set(own, flat.at[i]);
      if (!sketch.points.some((p) => p.id === own)) added.push({ id: own, at: flat.at[i] });
      return own;
    });
    return { ...curveOf(curve.id, curve.kind, ids, flat.radius ?? 0), ...(curve.construction && { construction: true }) };
  });
  if (!fits) return undefined;
  return {
    ...sketch, curves,
    points: [...sketch.points, ...added].map((p) => ({ ...p, at: moved.get(p.id) ?? p.at })),
  };
}
