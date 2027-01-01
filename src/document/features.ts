import { Matrix4, MathUtils, Vector3 } from 'three';
import { pathOf, planeMatrix, profileOf, type Drawn, type Loop, type Profile } from './sketch';
import { added, bodyMatrix, followed, movedPlane, transformed } from './transform';
import {
  SKETCH_AXES, type Body, type ChangeFeature, type Doc, type EdgeFeature, type Feature, type Group, type Made,
  type ShapeChange, type SketchFeature, type TransformFeature, type Vec2, type Vec3,
} from './types';

/**
 * Questions about how the features of a design relate. Documents are immutable, so answers are kept.
 *
 * A body is stored where it was before anything combined it with others, so that the features before
 * a step never depend on those after it. Here it is given as it stands: where its sketch and its
 * transforms have taken it and, if it is in a group, relative to that group's middle.
 */

export const isChange = (feature: Feature): feature is ChangeFeature => 'target' in feature;

export const isBody = (feature: Feature): feature is Body =>
  !isChange(feature) && feature.kind !== 'sketch';

const isTransform = (feature: Feature): feature is TransformFeature => feature.kind === 'transform';

export const isMade = (feature: Feature): feature is Made => 'sketch' in feature;

interface Index {
  /** Bodies as they stand, and everything else. */
  byId: Map<string, Feature>;
  /** Bodies where they were before they were combined with others. */
  before: Map<string, Body>;
  /** Bodies that no group has combined into another. */
  visible: Body[];
  parents: Map<string, string>;
  changes: Map<string, ChangeFeature[]>;
}

const indexes = new WeakMap<Feature[], Index>();
const NO_SHIFT: Vec3 = [0, 0, 0];

/** How far the coordinates inside a group are from those around it, as it was made. */
export const centerOf = (group: Body | undefined): Vec3 =>
  (group?.kind === 'group' && group.center) || NO_SHIFT;

function buildIndex(features: Feature[]): Index {
  const groups = new Map<string, Group>();
  const changes = new Map<string, ChangeFeature[]>();
  for (const feature of features) {
    if (feature.kind === 'group') feature.inputs.forEach((id) => groups.set(id, feature));
    if (isChange(feature)) {
      changes.set(feature.target, [...(changes.get(feature.target) ?? []), feature]);
    }
  }
  const byId = new Map<string, Feature>();
  const before = new Map<string, Body>();
  for (const f of features) {
    if (f.kind === 'sketch') {
      const support = f.on && before.get(f.on.body);
      byId.set(f.id, support ? { ...f, plane: movedPlane(f.plane, bodyMatrix(support)) } : f);
    } else if (isBody(f)) {
      const sketch = isMade(f) ? byId.get(f.sketch) : undefined;
      const made = isMade(f) && sketch?.kind === 'sketch' ? followed(f, sketch) : f;
      const body = transformed(made, (changes.get(f.id) ?? []).filter(isTransform));
      before.set(f.id, body);
      const shift = centerOf(groups.get(f.id));
      byId.set(f.id, shift.some(Boolean) ? { ...body, position: added(body.position, shift, -1) } : body);
    } else byId.set(f.id, f);
  }
  return {
    byId,
    before,
    visible: [...byId.values()].filter(isBody).filter((f) => !groups.has(f.id)),
    parents: new Map([...groups].map(([id, group]) => [id, group.id])),
    changes,
  };
}

function indexOf({ features }: Pick<Doc, 'features'>): Index {
  let index = indexes.get(features);
  if (!index) indexes.set(features, (index = buildIndex(features)));
  return index;
}

export const visibleBodies = (doc: Doc): Body[] => indexOf(doc).visible;

export const findFeature = (doc: Doc, id: string): Feature | undefined => indexOf(doc).byId.get(id);

export function findBody(doc: Doc, id: string): Body | undefined {
  const feature = findFeature(doc, id);
  return feature && isBody(feature) ? feature : undefined;
}

/** A body where it was before it was combined with others, which is where sketches on it lie. */
export const bodyBefore = (doc: Doc, id: string): Body | undefined => indexOf(doc).before.get(id);

export function findSketch(doc: Doc, id: string): SketchFeature | undefined {
  const feature = findFeature(doc, id);
  return feature?.kind === 'sketch' ? feature : undefined;
}

/** The sketch that says where a body is, if it is made from one. */
export const sketchOf = (doc: Doc, body: Body): SketchFeature | undefined =>
  isMade(body) ? findSketch(doc, body.sketch) : undefined;

/** Ids of all the sketches a body is made from. */
export const sketchesOf = (body: Made): string[] => {
  if (body.kind === 'sweep') return [body.sketch, body.path];
  return body.kind === 'loft' ? [body.sketch, ...body.then] : [body.sketch];
};

/** The bodies made from a sketch. */
export const madeFrom = (doc: Doc, sketchId: string): Body[] =>
  doc.features.flatMap((f) => (isMade(f) && sketchesOf(f).includes(sketchId) ? [f] : []));

/** The group that has combined this body, if any. */
export function parentOf(doc: Doc, id: string): Body | undefined {
  const parent = indexOf(doc).parents.get(id);
  return parent === undefined ? undefined : findBody(doc, parent);
}

/** The body on show that this one is part of; itself if it is not in a group. */
export function rootOf(doc: Doc, id: string): string {
  const parent = parentOf(doc, id);
  return parent ? rootOf(doc, parent.id) : id;
}

/** What has been done to a body after it was made, in order. */
const changesOf = (doc: Doc, bodyId: string) => indexOf(doc).changes.get(bodyId) ?? [];

export const edgeFeatures = (doc: Doc, bodyId: string): EdgeFeature[] =>
  changesOf(doc, bodyId).filter((f) => f.kind === 'edges');

export const transformsOf = (doc: Doc, bodyId: string): TransformFeature[] =>
  changesOf(doc, bodyId).filter(isTransform);

/** Ids of the features that one is made from or changes. */
export function usedBy(feature: Feature): string[] {
  if (isChange(feature)) return [feature.target];
  if (feature.kind === 'sketch') {
    return [...new Set([...(feature.on ? [feature.on.body] : []), ...(feature.uses ?? []).map((u) => u.body)])];
  }
  if (isMade(feature)) return sketchesOf(feature);
  if (feature.kind !== 'group') return [];
  const around = feature.repeat?.kind === 'circle' ? feature.repeat.around : undefined;
  return around ? [...feature.inputs, around] : feature.inputs;
}

/** A body with everything it is made from: its inputs, theirs, and all that was done to them. */
export function withDependencies(doc: Doc, id: string): Feature[] {
  const wanted = new Set<string>();
  const visit = (bodyId: string) => {
    const body = findBody(doc, bodyId);
    if (!body || wanted.has(bodyId)) return;
    wanted.add(bodyId);
    changesOf(doc, bodyId).forEach((e) => wanted.add(e.id));
    if (body.kind === 'group') body.inputs.forEach(visit);
    if (isMade(body)) sketchesOf(body).forEach((sketch) => wanted.add(sketch));
  };
  visit(id);
  return doc.features.filter((f) => wanted.has(f.id));
}

/** The outlines of a sketch, and where it lies as seen from the first one of a body. */
export interface Section {
  profile: Profile;
  /** Column by column. Left out for the first sketch itself. */
  matrix?: number[];
}

/** What the geometry engine needs to build a body, without having to know the document. */
export interface Recipe {
  body: Body;
  changes: ShapeChange[];
  inputs: Recipe[];
  /** The sketches it is made from. */
  sections?: Section[];
  /** What it is turned around. */
  axis?: { from: Vec2; to: Vec2 };
  /** What it is led along, and where that lies. */
  path?: { lines: Loop; matrix: number[] };
  /** Where a pattern puts its input, column by column. */
  copies?: number[][];
}

/** The line that a body is turned around, in its sketch. */
function axisOf(sketch: SketchFeature, id: string): { from: Vec2; to: Vec2 } | undefined {
  if (id === 'across') return { from: [0, 0], to: [1, 0] };
  if (id === 'up') return { from: [0, 0], to: [0, 1] };
  const line = profileOf(sketch).curves.find((c: Drawn) => c.id === id);
  return line?.kind === 'line' ? { from: line.from, to: line.to } : undefined;
}

export const isSketchAxis = (id: string): id is keyof typeof SKETCH_AXES => id in SKETCH_AXES;

/** Where a pattern puts its input, in the coordinates inside the group. The first stays as it is. */
function copiesOf(doc: Doc, { repeat, center }: Group): Matrix4[] {
  if (!repeat) return [];
  const shift = new Vector3(...(center ?? NO_SHIFT));
  const steps = (count: number) => Array.from({ length: Math.max(1, Math.round(count)) }, (_, i) => i);
  const along = (axis: number, length: number) => new Vector3().setComponent(axis, length);

  if (repeat.kind === 'line') {
    return repeat.rows
      .reduce<Vector3[]>(
        (places, { axis, distance, count }) =>
          steps(count).flatMap((i) => places.map((p) => p.clone().add(along(axis, i * distance)))),
        [new Vector3()],
      )
      .map((p) => new Matrix4().makeTranslation(p));
  }
  /** Something done around a point, which is given as it was before the pattern. */
  const around = (point: Vector3, turn: Matrix4) => {
    const at = point.clone().sub(shift);
    return new Matrix4().makeTranslation(at).multiply(turn).multiply(new Matrix4().makeTranslation(at.negate()));
  };
  if (repeat.kind === 'mirror') {
    const flip = new Vector3(1, 1, 1).setComponent(repeat.axis, -1);
    return [new Matrix4(), around(along(repeat.axis, repeat.at), new Matrix4().makeScale(flip.x, flip.y, flip.z))];
  }
  const { axis, angle, count } = repeat;
  const middle = repeat.around ? bodyBefore(doc, repeat.around)?.position : undefined;
  // All the way round, the last one would be where the first is.
  const gaps = Math.abs(angle) >= 360 ? count : Math.max(1, count - 1);
  return steps(count).map((i) =>
    around(
      new Vector3(...(middle ?? NO_SHIFT)),
      new Matrix4().makeRotationAxis(along(axis, 1), MathUtils.degToRad((angle * i) / gaps)),
    ),
  );
}

export function recipeFor(doc: Doc, id: string): Recipe {
  const body = findBody(doc, id);
  if (!body) throw new Error('part of the design is missing');
  const changes = changesOf(doc, id).filter((f) => !isTransform(f)) as ShapeChange[];
  const recipe: Recipe = { body, changes, inputs: [] };
  if (body.kind === 'group') {
    recipe.inputs = body.inputs.map((input) => recipeFor(doc, input));
    if (body.repeat) recipe.copies = copiesOf(doc, body).map((m) => m.toArray());
  }
  const sketch = sketchOf(doc, body);
  if (isMade(body) && sketch) {
    const back = planeMatrix(sketch.plane).invert();
    const seen = (other: SketchFeature) => back.clone().multiply(planeMatrix(other.plane)).toArray();
    recipe.sections = [{ profile: profileOf(sketch) }];
    if (body.kind === 'revolve') recipe.axis = axisOf(sketch, body.axis);
    if (body.kind === 'loft') {
      const others = body.then.flatMap((other) => findSketch(doc, other) ?? []);
      recipe.sections.push(...others.map((s) => ({ profile: profileOf(s), matrix: seen(s) })));
    }
    const path = body.kind === 'sweep' ? findSketch(doc, body.path) : undefined;
    if (path) recipe.path = { lines: pathOf(path), matrix: seen(path) };
  }
  return recipe;
}

/** Everything that affects a body's local geometry. Placement, name and colour are excluded. */
export function recipeKey({ body, changes, inputs, ...made }: Recipe): string {
  const { name, color, hole, position, rotation, formulas, ...shape } = body;
  const { of, center, repeat, ...lasting } = shape as Partial<Group>;
  return JSON.stringify([
    lasting,
    // A thread is cut wider than it is as a rod.
    body.kind === 'thread' && body.hole,
    changes.map(({ name, formulas: _, ...change }) => change),
    inputs.map((i) => [recipeKey(i), i.body.position, i.body.rotation, i.body.hole]),
    made,
  ]);
}
