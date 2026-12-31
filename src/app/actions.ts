import { Box3, Quaternion, Vector3 } from 'three';
import { sameEdge } from '../document/edges';
import { createEdgeFeature, createPrimitive, EDGE_STYLES, newId } from '../document/factory';
import {
  edgeFeatures, findBody, findFeature, parentOf, recipeFor, rootOf, visibleBodies,
  withDependencies,
} from '../document/features';
import {
  alignOffsets, cloneFeatures, mapBodies, mirrorBody, refitGroup, removeBodies, ungroup,
  type AlignMode,
} from '../document/operations';
import { bodyMatrix, boundsOf, clean, toRotation } from '../document/transform';
import type {
  Body, Doc, EdgeFeature, EdgeRef, EdgeStyle, Feature, GroupOp, PrimitiveKind, Vec3,
} from '../document/types';
import { call, getMesh } from '../geometry/client';
import { recipeAssets } from '../geometry/recipeAssets';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';

const doc = () => useDocument.getState().doc;
const apply = (...args: Parameters<ReturnType<typeof useDocument.getState>['apply']>) =>
  useDocument.getState().apply(...args);
const editor = () => useEditor.getState();

export const selectedBodies = (): Body[] =>
  editor().selection.flatMap((id) => findBody(doc(), id) ?? []);

/** Reports failures of async actions in the status bar instead of dropping them. */
export async function guard(label: string, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    editor().notify(`${label} failed: ${(error as Error).message}`);
  }
}

export function addFeatures(features: Feature[], bodyIds: string[]): void {
  apply((d) => ({ ...d, features: [...d.features, ...features] }));
  editor().select(bodyIds);
}

/** Switches between Basic and Advanced, leaving nothing active that Basic cannot show. */
export function setAdvanced(advanced: boolean): void {
  if (!advanced) {
    const { mode, selection, select, set } = editor();
    if (mode === 'edges') set({ mode: 'select' });
    select([...new Set(selection.map((id) => rootOf(doc(), id)))]);
  }
  useLook.setState({ advanced });
}

// ---- adding and changing bodies -------------------------------------------

/** Where a body of `height` rests on a surface point with the given normal. */
function placement(point: Vector3, normal: Vector3, height: number) {
  return {
    position: point
      .clone()
      .addScaledVector(normal, height / 2)
      .toArray()
      .map(clean) as Vec3,
    rotation: toRotation(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal)),
  };
}

/** Steps sideways on the workplane until a body of `size` no longer overlaps another. */
function freeSpot(size: Vec3): { point: Vector3; normal: Vector3 } {
  const { workplane } = editor();
  const normal = new Vector3(...workplane.normal);
  const along = new Vector3(1, 0, 0).applyQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal),
  );
  const point = new Vector3(...workplane.origin);
  const reach = ([width, depth]: Vec3) => Math.max(width, depth) / 2;
  const taken = () => {
    const centre = point.clone().addScaledVector(normal, size[2] / 2);
    return visibleBodies(doc()).some(
      (b) => centre.distanceTo(new Vector3(...b.position)) < reach(size) + reach(b.size),
    );
  };
  while (taken()) point.addScaledVector(along, 5);
  return { point, normal };
}

export function addShape(kind: PrimitiveKind, at?: { point: Vector3; normal: Vector3 }) {
  return guard('Adding the shape', async () => {
    const body = createPrimitive(kind);
    if (body.kind === 'text') {
      const aspect = await call('textAspect', { text: body.text });
      body.size = [clean(body.size[1] * aspect), body.size[1], body.size[2]];
    }
    const { point, normal } = at ?? freeSpot(body.size);
    addFeatures([{ ...body, ...placement(point, normal, body.size[2]) }], [body.id]);
  });
}

/** Fits every group around a changed body to its new shape, from the inside out. */
async function refitted(changed: Doc, id: string): Promise<Doc> {
  let result = changed;
  for (let group = parentOf(result, id); group; group = parentOf(result, group.id)) {
    if (group.kind !== 'group') break;
    const inputs = group.inputs.map((input) => recipeFor(result, input));
    const params = { op: group.op, inputs };
    const layout = await call('layout', params, recipeAssets(inputs, result.assets));
    if (!layout) throw new Error(`nothing would be left of ${group.name}`);
    result = refitGroup(result, group.id, layout);
  }
  return result;
}

/** Applies a change to a body, and to the groups that contain it. */
function change(id: string, step: (d: Doc) => Doc, coalesceKey?: string): Promise<void> {
  if (!parentOf(doc(), id)) {
    apply(step, coalesceKey);
    return Promise.resolve();
  }
  return guard('Changing the part', async () => {
    const before = doc();
    const after = await refitted(step(before), id);
    // Something newer has been done in the meantime, such as the next step of a slider.
    if (doc() === before) apply(() => after, coalesceKey);
  });
}

export const updateBody = (id: string, patch: Partial<Body>, coalesceKey?: string) =>
  change(id, mapBodies([id], (b) => ({ ...b, ...patch }) as Body), coalesceKey);

export function updateSelection(patch: { color?: string; hole?: boolean }, coalesceKey?: string) {
  const { selection } = editor();
  const step = mapBodies(selection, (b) => ({ ...b, ...patch }));
  if (selection.length === 1) void change(selection[0], step, coalesceKey);
  else apply(step, coalesceKey);
}

/** New text keeps its height and depth; the width follows the lettering. */
export function setText(id: string, text: string) {
  return guard('Changing the text', async () => {
    if (!text.trim()) return;
    const aspect = await call('textAspect', { text });
    const size = findBody(doc(), id)?.size;
    if (size) await updateBody(id, { text, size: [clean(size[1] * aspect), size[1], size[2]] } as Partial<Body>);
  });
}

export function deleteSelection(): void {
  const { openEdges } = editor();
  if (openEdges) return deleteEdges(openEdges);
  // A part of a group cannot go on its own: the group would refer to something that is gone.
  const selection = editor().selection.filter((id) => !parentOf(doc(), id));
  if (!selection.length) return;
  apply((d) => removeBodies(d, selection));
  editor().select([]);
}

function insertCopies(features: Feature[], bodyIds: string[], offset: Vec3): string[] {
  const copies = cloneFeatures(features, offset, bodyIds);
  const ids = features.flatMap((f, i) => (bodyIds.includes(f.id) ? [copies[i].id] : []));
  addFeatures(copies, ids);
  return ids;
}

const copied = () => {
  const bodyIds = editor().selection.filter((id) => !parentOf(doc(), id));
  return { bodyIds, features: bodyIds.flatMap((id) => withDependencies(doc(), id)) };
};

export function duplicate(): void {
  const { bodyIds, features } = copied();
  const step = Math.max(editor().snap, 1) * 5;
  if (features.length) insertCopies(features, bodyIds, [step, step, 0]);
}

export function copy(): void {
  const clipboard = copied();
  if (clipboard.features.length) editor().set({ clipboard });
}

export function cut(): void {
  const clipboard = copied();
  if (!clipboard.features.length) return;
  editor().set({ clipboard: { ...clipboard, wasCut: true } });
  apply((d) => removeBodies(d, clipboard.bodyIds));
  editor().select([]);
}

export function paste(): void {
  const { bodyIds, features, wasCut } = editor().clipboard;
  if (!features.length) return;
  insertCopies(features, bodyIds, wasCut ? [0, 0, 0] : [5, 5, 0]);
  // The next copy goes beside this one.
  editor().set({ clipboard: copied() });
}

export function selectAll(): void {
  editor().select(visibleBodies(doc()).map((b) => b.id));
}

export function nudge(delta: Vec3): void {
  const moved = (b: Body) => ({ ...b, position: b.position.map((p, i) => clean(p + delta[i])) as Vec3 });
  const { selection } = editor();
  if (selection.length === 1) void change(selection[0], mapBodies(selection, moved), 'nudge');
  else apply(mapBodies(selection, moved), 'nudge');
}

// ---- groups ----------------------------------------------------------------

const GROUP_NAMES: Record<GroupOp, string> = {
  group: 'Group',
  union: 'Union',
  subtract: 'Difference',
  intersect: 'Intersection',
};

export function groupSelection(op: GroupOp) {
  return guard(GROUP_NAMES[op], async () => {
    // Selection order matters: subtraction removes the later bodies from the first.
    const before = doc();
    const members = selectedBodies().filter((b) => !parentOf(before, b.id));
    if (members.length < 2) return;

    const ids = members.map((m) => m.id);
    const inputs = ids.map((id) => recipeFor(before, id));
    const layout = await call('layout', { op, inputs }, recipeAssets(inputs, before.assets));
    if (!layout) throw new Error('nothing would be left');
    if (doc() !== before) throw new Error('the design changed while computing, please retry');

    const first = members.find((m) => !m.hole) ?? members[0];
    const group: Body = {
      id: newId(),
      kind: 'group',
      op,
      name: GROUP_NAMES[op],
      color: first.color,
      hole: op === 'group' && members.every((m) => m.hole),
      position: layout.center.map(clean) as Vec3,
      rotation: [0, 0, 0],
      size: layout.size.map(clean) as Vec3,
      naturalSize: layout.size.map(clean) as Vec3,
      inputs: ids,
    };
    const recentred = mapBodies(ids, (b) => ({
      ...b,
      position: b.position.map((p, i) => p - layout.center[i]) as Vec3,
    }));
    apply((d) => ({ ...recentred(d), features: [...recentred(d).features, group] }));
    editor().select([group.id]);
  });
}

export function ungroupSelection(): void {
  const groups = selectedBodies().flatMap((b) =>
    b.kind === 'group' && !parentOf(doc(), b.id) ? [b] : [],
  );
  if (!groups.length) return;
  apply((d) => groups.reduce((result, g) => ungroup(result, g.id), d));
  editor().select(groups.flatMap((g) => g.inputs));
}

// ---- edges -----------------------------------------------------------------

/** Radius a new rounding starts with (mm). */
const FIRST_AMOUNT = 1;

/** Adds an edge to the picked ones, or takes it out again. */
export function pickEdge(edge: EdgeRef): void {
  const { pickedEdges } = editor();
  const others = pickedEdges.filter((e) => !sameEdge(e, edge));
  editor().set({ pickedEdges: others.length < pickedEdges.length ? others : [...pickedEdges, edge] });
}

/** Rounds or chamfers the edges picked in edge mode. */
export function roundPickedEdges(style: EdgeStyle): void {
  const { selection, pickedEdges } = editor();
  if (selection.length !== 1 || !pickedEdges.length) return;
  const feature = createEdgeFeature(selection[0], pickedEdges, FIRST_AMOUNT, style);
  void change(selection[0], (d) => ({ ...d, features: [...d.features, feature] }));
  editor().set({ mode: 'select', pickedEdges: [], openEdges: feature.id });
}

/** The feature that rounds every edge of a body, if it has one. */
export const allEdgesOf = (d: Doc, bodyId: string): EdgeFeature | undefined =>
  edgeFeatures(d, bodyId).find((f) => f.edges === 'all');

/** Rounds every edge of a body; 0 makes them sharp again. */
export function roundAllEdges(bodyId: string, amount: number): void {
  const existing = allEdgesOf(doc(), bodyId);
  if (existing && amount > 0) return updateEdges(existing.id, { amount });
  if (existing) return deleteEdges(existing.id);
  if (amount <= 0) return;
  const feature = createEdgeFeature(bodyId, 'all', amount);
  void change(bodyId, (d) => ({ ...d, features: [...d.features, feature] }), `${bodyId}-edges`);
}

export function updateEdges(
  id: string,
  patch: Partial<Pick<EdgeFeature, 'amount' | 'style'>>,
): void {
  const feature = findFeature(doc(), id);
  if (feature?.kind !== 'edges') return;
  const name = patch.style ? { name: EDGE_STYLES[patch.style] } : {};
  void change(
    feature.target,
    (d) => ({
      ...d,
      features: d.features.map((f) =>
        f.id === id ? ({ ...f, ...patch, ...name } as EdgeFeature) : f,
      ),
    }),
    `${feature.target}-edges`,
  );
}

export function deleteEdges(id: string): void {
  const feature = findFeature(doc(), id);
  if (feature?.kind !== 'edges') return;
  if (editor().openEdges === id) editor().set({ openEdges: undefined });
  void change(feature.target, (d) => ({ ...d, features: d.features.filter((f) => f.id !== id) }));
}

// ---- arranging -------------------------------------------------------------

/** What can be arranged in the scene: whole bodies, not parts of groups. */
const arrangeable = () => selectedBodies().filter((b) => !parentOf(doc(), b.id));

async function worldBounds(body: Body): Promise<Box3> {
  const { assets } = doc();
  const recipe = recipeFor(doc(), body.id);
  try {
    const { min, max } = await call('bounds', { recipe }, recipeAssets([recipe], assets));
    return new Box3(new Vector3(...min), new Vector3(...max));
  } catch {
    // An imported mesh that is not watertight has only its triangles to go by.
    return boundsOf((await getMesh(recipe, assets)).positions, bodyMatrix(body));
  }
}

/** Moves each selected body straight down (or up) until its lowest point touches the ground. */
export function placeOnGround() {
  return guard('Place on ground', async () => {
    const bodies = arrangeable();
    const boxes = await Promise.all(bodies.map(worldBounds));
    const drop = new Map(bodies.map((b, i) => [b.id, boxes[i].min.z]));
    if (boxes.every((b) => clean(b.min.z) === 0)) return;
    apply(
      mapBodies([...drop.keys()], (b) => ({
        ...b,
        position: [b.position[0], b.position[1], clean(b.position[2] - drop.get(b.id)!)],
      })),
    );
  });
}

/** Mirrors the selection as a whole, so it stays in the space it already occupies. */
export function mirror(axis: 0 | 1 | 2) {
  return guard('Mirror', async () => {
    const bodies = arrangeable();
    if (!bodies.length) return;
    const all = (await Promise.all(bodies.map(worldBounds))).reduce((a, b) => a.union(b));
    const middle = (all.min.getComponent(axis) + all.max.getComponent(axis)) / 2;
    apply(mapBodies(bodies.map((b) => b.id), (b) => mirrorBody(b, axis, middle)));
  });
}

export function align(axis: 0 | 1 | 2, mode: AlignMode) {
  return guard('Align', async () => {
    const bodies = arrangeable();
    if (bodies.length < 2) return;
    const boxes = await Promise.all(bodies.map(worldBounds));
    const offsets = alignOffsets(
      boxes.map((b) => ({ min: b.min.getComponent(axis), max: b.max.getComponent(axis) })),
      mode,
    );
    const offsetOf = new Map(bodies.map((b, i) => [b.id, offsets[i]]));
    apply(
      mapBodies([...offsetOf.keys()], (b) => {
        const position = [...b.position] as Vec3;
        position[axis] = clean(position[axis] + offsetOf.get(b.id)!);
        return { ...b, position };
      }),
    );
  });
}
