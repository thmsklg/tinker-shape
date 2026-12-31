import type { Body, Doc, EdgeFeature, Feature } from './types';

/** Questions about how the features of a design relate. Documents are immutable, so answers are kept. */

export const isBody = (feature: Feature): feature is Body => feature.kind !== 'edges';

interface Index {
  byId: Map<string, Feature>;
  /** Bodies that no group has combined into another. */
  visible: Body[];
  parents: Map<string, string>;
  edges: Map<string, EdgeFeature[]>;
}

const indexes = new WeakMap<Feature[], Index>();

function indexOf({ features }: Pick<Doc, 'features'>): Index {
  let index = indexes.get(features);
  if (!index) {
    const parents = new Map<string, string>();
    const edges = new Map<string, EdgeFeature[]>();
    for (const feature of features) {
      if (feature.kind === 'group') feature.inputs.forEach((id) => parents.set(id, feature.id));
      if (feature.kind === 'edges') {
        edges.set(feature.target, [...(edges.get(feature.target) ?? []), feature]);
      }
    }
    index = {
      byId: new Map(features.map((f) => [f.id, f])),
      visible: features.filter(isBody).filter((f) => !parents.has(f.id)),
      parents,
      edges,
    };
    indexes.set(features, index);
  }
  return index;
}

export const visibleBodies = (doc: Doc): Body[] => indexOf(doc).visible;

export const findFeature = (doc: Doc, id: string): Feature | undefined => indexOf(doc).byId.get(id);

export function findBody(doc: Doc, id: string): Body | undefined {
  const feature = findFeature(doc, id);
  return feature && isBody(feature) ? feature : undefined;
}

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

export const edgeFeatures = (doc: Doc, bodyId: string): EdgeFeature[] =>
  indexOf(doc).edges.get(bodyId) ?? [];

/** A body with everything it is made from: its inputs, theirs, and all their edge features. */
export function withDependencies(doc: Doc, id: string): Feature[] {
  const wanted = new Set<string>();
  const visit = (bodyId: string) => {
    const body = findBody(doc, bodyId);
    if (!body || wanted.has(bodyId)) return;
    wanted.add(bodyId);
    edgeFeatures(doc, bodyId).forEach((e) => wanted.add(e.id));
    if (body.kind === 'group') body.inputs.forEach(visit);
  };
  visit(id);
  return doc.features.filter((f) => wanted.has(f.id));
}

/** What the geometry engine needs to build a body, without having to know the document. */
export interface Recipe {
  body: Body;
  edges: EdgeFeature[];
  inputs: Recipe[];
}

export function recipeFor(doc: Doc, id: string): Recipe {
  const body = findBody(doc, id);
  if (!body) throw new Error('part of the design is missing');
  return {
    body,
    edges: edgeFeatures(doc, id),
    inputs: body.kind === 'group' ? body.inputs.map((input) => recipeFor(doc, input)) : [],
  };
}

/** Everything that affects a body's local geometry. Placement, name and colour are excluded. */
export function recipeKey({ body, edges, inputs }: Recipe): string {
  const { name, color, hole, position, rotation, ...shape } = body;
  return JSON.stringify([
    shape,
    edges.map(({ id, style, amount, edges }) => [id, style, amount, edges]),
    inputs.map((i) => [recipeKey(i), i.body.position, i.body.rotation, i.body.hole]),
  ]);
}
