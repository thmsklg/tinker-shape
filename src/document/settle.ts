import { Vector3 } from 'three';
import { bodyBefore, findFeature, isBody, isMade, recipeFor, recipeKey, usedBy, type Recipe } from './features';
import { refitGroup } from './operations';
import { clean } from './transform';
import { flattened, seenFrom, withEdgesAt, type EdgeShape } from './usedEdges';
import type { Box, Doc, EdgeRef, FaceRef, Feature, MeshAsset, SketchFeature, Vec3 } from './types';

/**
 * Some of what a design holds only the geometry kernel can tell: how big a group or a sweep is, and
 * where the face is that a sketch lies on. Each of these notes what it was measured from, so after
 * any change it is known what has to be measured again.
 */

export interface FlatFace {
  origin: Vec3;
  normal: Vec3;
}

export interface Measure {
  /** The box around what a recipe makes: for a group among its inputs, else in its first sketch. */
  box(recipe: Recipe, assets: Record<string, MeshAsset>): Promise<Box | null>;
  /** A flat face in its body's coordinates, or null if it is not there or not flat. */
  face(recipe: Recipe, face: FaceRef, assets: Record<string, MeshAsset>): Promise<FlatFace | null>;
  /** An edge in its body's coordinates, or null if it is neither straight nor round. */
  edge(recipe: Recipe, edge: EdgeRef, assets: Record<string, MeshAsset>): Promise<EdgeShape | null>;
  /** A sketch with its rules made true again, or undefined if they cannot be. */
  solve(sketch: SketchFeature): Promise<SketchFeature | undefined>;
}

/** Short, and different for different texts for all practical purposes. */
function hashOf(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

const sources = new WeakMap<Feature[], Map<string, string | undefined>>();

/** What a feature has to be measured from, or undefined if nothing about it is measured. */
function sourceOf(doc: Doc, feature: Feature): string | undefined {
  let known = sources.get(doc.features);
  if (!known) sources.set(doc.features, (known = new Map()));
  if (!known.has(feature.id)) known.set(feature.id, findSource(doc, feature));
  return known.get(feature.id);
}

function findSource(doc: Doc, feature: Feature): string | undefined {
  if (feature.kind === 'sketch') {
    const { on, uses = [] } = feature;
    if (!on && !uses.length) return undefined;
    const face = on ? recipeKey(recipeFor(doc, on.body)) + JSON.stringify(on.face) : '';
    const edges = uses.map(({ body, edge }) => {
      const { recipe, matrix } = seenFrom(doc, feature.id, body);
      return [recipeKey(recipe), matrix.map(clean), edge];
    });
    return hashOf(face + (edges.length ? JSON.stringify(edges) : ''));
  }
  if (!isBody(feature)) return undefined;
  if (feature.kind === 'group') {
    const { inputs } = recipeFor(doc, feature.id);
    // Where they were before the group, as measuring it changes where they are inside.
    const places = usedBy(feature).map((id) => bodyBefore(doc, id)?.position);
    const parts = inputs.map((r) => [recipeKey(r), r.body.rotation, r.body.hole]);
    return hashOf(JSON.stringify([feature.op, feature.repeat, parts, places]));
  }
  if (!isMade(feature) || feature.kind === 'extrude') return undefined;
  const { sections, axis, path } = recipeFor(doc, feature.id);
  const { angle, reverse, straight } = feature as { angle?: number; reverse?: boolean; straight?: boolean };
  return hashOf(JSON.stringify([sections, axis, path, angle, reverse, straight]));
}

const noted = (feature: Feature) => ('of' in feature ? feature.of : undefined);

const NEVER = Symbol('never measured');

/** Ids of the features that have to be measured again. Designs from older versions have no notes yet. */
function firstStale(doc: Doc, before: Doc | undefined, done: Set<string>): { raw: Feature; source: string } | undefined {
  for (const raw of doc.features) {
    if (done.has(raw.id)) continue;
    const source = sourceOf(doc, raw);
    if (source === undefined) continue;
    const old = before && findFeature(before, raw.id) ? sourceOf(before, raw) : NEVER;
    if ((noted(raw) ?? (isOld(raw) ? old : NEVER)) !== source) return { raw, source };
  }
  return undefined;
}

/** A group from before its middle was stored, which fits its inputs as it is. */
const isOld = (feature: Feature) => feature.kind === 'group' && !feature.center;

export const isSettled = (doc: Doc, before?: Doc): boolean => !firstStale(doc, before, new Set());

const patched = (doc: Doc, id: string, change: (feature: Feature) => Feature): Doc => ({
  ...doc, features: doc.features.map((f) => (f.id === id ? change(f) : f)),
});

/** A sketch moved onto where its face is now. Its drawing keeps its place beside the body's middle. */
function resting(sketch: SketchFeature, face: FlatFace | null): SketchFeature {
  const { lost, ...on } = sketch.on!;
  if (!face) return { ...sketch, on: { ...on, lost: true } };
  const normal = new Vector3(...face.normal);
  const origin = new Vector3(...sketch.plane.origin);
  const gap = new Vector3(...face.origin).sub(origin).dot(normal);
  return {
    ...sketch,
    on,
    plane: {
      ...sketch.plane,
      origin: origin.addScaledVector(normal, gap).toArray().map(clean) as Vec3,
      normal: normal.toArray().map(clean) as Vec3,
    },
  };
}

/** A sketch whose used edges are where the parts have them now, and the rest of it after them. */
async function following(doc: Doc, sketch: SketchFeature, measure: Measure): Promise<SketchFeature | undefined> {
  try {
    const flats = await Promise.all(
      sketch.uses!.map(async ({ curve, body, edge }) => {
        const { recipe, matrix } = seenFrom(doc, sketch.id, body);
        const shape = await measure.edge(recipe, edge, doc.assets);
        if (!shape) throw new Error('the edge is no longer straight or round');
        return [curve, flattened(shape, matrix)] as const;
      }),
    );
    const { adrift, ...moved } = withEdgesAt(sketch, new Map(flats)) ?? {};
    return 'curves' in moved ? await measure.solve(moved as SketchFeature) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Measures whatever a change has made out of date, in the order the features were made.
 * `strict` refuses a change that leaves nothing of a group; otherwise the group just stays as it was.
 */
export async function settled(
  doc: Doc,
  measure: Measure,
  { before, strict = true }: { before?: Doc; strict?: boolean } = {},
): Promise<Doc> {
  const done = new Set<string>();
  let result = doc;
  for (let stale; (stale = firstStale(result, before, done)); ) {
    const { raw, source } = stale;
    done.add(raw.id);
    if (raw.kind === 'sketch') {
      if (raw.on) {
        const face = await measure.face(recipeFor(result, raw.on.body), raw.on.face, result.assets).catch(() => null);
        result = patched(result, raw.id, (f) => resting(f as SketchFeature, face));
      }
      if (raw.uses?.length) {
        const sketch = result.features.find((f) => f.id === raw.id) as SketchFeature;
        const next = await following(result, sketch, measure);
        result = patched(result, raw.id, () => next ?? { ...sketch, adrift: true });
      }
      // Moving the sketch has changed how it lies to the edges, which is not to be measured again.
      const of = sourceOf(result, raw);
      result = patched(result, raw.id, (f) => ({ ...f, of }) as Feature);
      continue;
    }
    try {
      const box = await measure.box(recipeFor(result, raw.id), result.assets);
      if (!box) throw new Error(`nothing would be left of ${raw.name}`);
      result =
        raw.kind === 'group'
          ? refitGroup(result, raw.id, box)
          : patched(result, raw.id, (f) => ({
              ...f,
              box: { center: box.center.map(clean), size: box.size.map(clean) },
            }) as Feature);
    } catch (error) {
      // What is made from a broken sketch says so itself; the rest of the design goes on.
      if (strict && raw.kind === 'group') throw error;
    }
    result = patched(result, raw.id, (f) => ({ ...f, of: source }) as Feature);
  }
  return result;
}
