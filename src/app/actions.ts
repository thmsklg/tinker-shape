import { Box3, Quaternion, Vector3 } from 'three';
import { sameEdge } from '../document/edges';
import { createDraft, createEdgeFeature, createPrimitive, createShell, createTransform, EDGE_STYLES } from '../document/factory';
import {
  edgeFeatures, findBody, findFeature, isChange, parentOf, recipeFor, rootOf, visibleBodies,
  withDependencies,
} from '../document/features';
import {
  alignOffsets, canStandAt, cloneFeatures, mapBodies, mirrorBody, placeByTransform, removeBodies, ungroup, withGroup,
  type AlignMode,
} from '../document/operations';
import { bodyMatrix, boundsOf, clean, toQuaternion, toRotation } from '../document/transform';
import type {
  Body, ChangeFeature, Doc, EdgeFeature, EdgeRef, EdgeStyle, FaceRef, Feature, GroupOp, PrimitiveKind, TransformFeature, Vec3,
} from '../document/types';
import { withFormula, withNewVariable } from '../document/variables';
import { call, getMesh } from '../geometry/client';
import { recipeAssets } from '../geometry/recipeAssets';
import { useDocument } from '../state/documentStore';
import { GROUND, PICKS_FACES, useEditor, type Tool } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { change, rollTo } from './commit';
import { nextName } from './naming';
import { isPartHidden } from './showing';

const doc = () => useDocument.getState().doc;
const apply = (step: (d: Doc) => Doc, coalesceKey?: string) => void change(step, coalesceKey);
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
    const { mode, selection, select, set, workplane, shapeSketch } = editor();
    // The editor of the Sketch extrusion shape is the same in both.
    if (mode === 'edges' || (mode === 'sketch' && !shapeSketch) || PICKS_FACES.includes(mode)) set({ mode: 'select', workplane: mode === 'sketch' ? GROUND : workplane });
    select([...new Set(selection.map((id) => rootOf(doc(), id)))]);
  }
  // Each has its own way to show the handles, so none are left over from the other.
  editor().set({ tool: undefined });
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

export const updateBody = (id: string, patch: Partial<Body>, coalesceKey?: string) =>
  change(mapBodies([id], (b) => ({ ...b, ...patch }) as Body), coalesceKey);

/** Changes the size of a body without moving the side it stands on. */
export function standWithSize(id: string, size: Vec3, patch: Partial<Body> = {}): void {
  const body = findBody(doc(), id);
  if (!body) return;
  const up = new Vector3(0, 0, (size[2] - body.size[2]) / 2).applyQuaternion(toQuaternion(body.rotation));
  const position = up.toArray().map((v, i) => clean(body.position[i] + v)) as Vec3;
  void updateBody(id, { ...patch, size, position } as Partial<Body>);
}

export function updateSelection(patch: { color?: string; hole?: boolean }, coalesceKey?: string) {
  const { selection } = editor();
  apply(mapBodies(selection, (b) => ({ ...b, ...patch })), coalesceKey);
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
  const { openFeature } = editor();
  if (openFeature && findFeature(doc(), openFeature)) return deleteChange(openFeature);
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
  // Two parts can be made from the same sketch, which is then copied once.
  const features = new Set(bodyIds.flatMap((id) => withDependencies(doc(), id)));
  return { bodyIds, features: [...features] };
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
  editor().select(visibleBodies(doc()).map((b) => b.id).filter((id) => !isPartHidden(id)));
}

export function nudge(delta: Vec3): void {
  const moved = (b: Body) => ({ ...b, position: b.position.map((p, i) => clean(p + delta[i])) as Vec3 });
  const { selection } = editor();
  const open = openTransform();
  if (open) return updateTransform(open.id, { move: open.move.map((m, i) => clean(m + delta[i])) as Vec3 });
  apply(mapBodies(selection, moved), 'nudge');
}

// ---- moving and turning ------------------------------------------------------

/** The transform whose settings are open. */
export function openTransform(): TransformFeature | undefined {
  const { openFeature } = editor();
  const feature = openFeature ? findFeature(doc(), openFeature) : undefined;
  return feature?.kind === 'transform' ? feature : undefined;
}

/** The handles to show in the view: in Basic while switched on, in Advanced for an open transform. */
export function activeTool(): Tool | undefined {
  const { tool, mode } = editor();
  if (mode !== 'select') return undefined;
  if (!useLook.getState().advanced) return tool;
  return openTransform() && (tool ?? 'translate');
}

/** Basic switches the handles on or off; Advanced adds a transform to the selected part. */
export function chooseTool(tool: Tool): void {
  const { mode, selection, set, notify } = editor();
  if (!useLook.getState().advanced) {
    set({ mode: 'select', tool: mode === 'select' && editor().tool === tool ? undefined : tool });
    return;
  }
  if (openTransform()) return set({ tool });
  const [id, ...others] = selection.filter((s) => !parentOf(doc(), s));
  if (!id || others.length) return notify('Select one part first, then choose Transform.');
  const feature = named(createTransform(id));
  apply((d) => ({ ...d, features: [...d.features, feature] }));
  openChange(feature);
  set({ tool });
}

/** Opens the settings of a feature that changes a body. */
export function openChange({ id, target }: ChangeFeature): void {
  editor().select([target]);
  editor().set({ mode: 'select', openFeature: id });
}

/** Changes some settings of a feature. Quick changes of the same ones become one step to undo. */
export const patchFeature = (id: string, patch: object) =>
  apply(
    (d) => ({ ...d, features: d.features.map((f) => (f.id === id ? ({ ...f, ...patch } as Feature) : f)) }),
    `${id}-${Object.keys(patch).join()}`,
  );

/** Puts a formula in the place of a number, or a number in the place of a formula. */
export const setFormula = (id: string, path: string, text: string) =>
  void change((d) => withFormula(d, id, path, text), undefined, 'The formula');

export const changeVariables = (step: (d: Doc) => Doc) => void change(step, undefined, 'The variable');

export const addVariable = (name: string) => changeVariables((d) => withNewVariable(d, name));

/** Moves a step to another place in the list, if nothing it depends on is in between. */
export function moveFeature(id: string, to: number): void {
  const { features } = doc();
  const feature = features.find((f) => f.id === id);
  if (!feature || features.indexOf(feature) === to || to < 0 || to >= features.length) return;
  if (!canStandAt(features, feature, to)) {
    editor().notify(`${feature.name} cannot go there: it has to come after what it is made from, and before what uses it.`);
    return;
  }
  const others = features.filter((f) => f !== feature);
  void change((d) => ({ ...d, features: others.toSpliced(to, 0, feature) }), undefined, 'Moving the step');
}

/** Shows the design as it was after this many steps. */
export async function rollBack(count?: number): Promise<void> {
  const { select, set } = editor();
  select([]);
  set({ mode: 'select' });
  await rollTo(count).catch((error: Error) => editor().notify(`Rolling back failed: ${error.message}`));
}

export function updateTransform(id: string, patch: Partial<Pick<TransformFeature, 'move' | 'turn'>>): void {
  const feature = findFeature(doc(), id);
  if (feature?.kind !== 'transform') return;
  patchFeature(id, patch);
}

/** Puts bodies where they were dragged to: with the open transform, if it is theirs. */
export function placeBodies(places: Map<string, Partial<Pick<Body, 'position' | 'rotation'>>>): void {
  const open = openTransform();
  const place = open && places.get(open.target);
  if (open && place) apply(placeByTransform(open.id, place));
  else apply(mapBodies([...places.keys()], (b) => ({ ...b, ...places.get(b.id) })));
}

// ---- groups ----------------------------------------------------------------

export const GROUP_NAMES: Record<GroupOp, string> = {
  group: 'Group',
  union: 'Union',
  subtract: 'Difference',
  intersect: 'Intersection',
  pattern: 'Pattern',
};

export async function groupSelection(op: GroupOp): Promise<void> {
  const inputs = selectedBodies().filter((b) => !parentOf(doc(), b.id)).map((b) => b.id);
  if (inputs.length < 2) return;
  const name = GROUP_NAMES[op];
  let id = '';
  const step = (d: Doc) => {
    const made = withGroup(d, { op, inputs, name });
    id = made.id;
    return made.doc;
  };
  if (await change(step, undefined, name)) editor().select([id]);
}

export function ungroupSelection(): void {
  const groups = selectedBodies().flatMap((b) =>
    b.kind === 'group' && !parentOf(doc(), b.id) ? [b] : [],
  );
  if (!groups.length) return;
  apply((d) => groups.reduce((result, g) => ungroup(result, g.id), d));
  editor().select(groups.flatMap((g) => g.inputs));
}

/** Numbers a new feature. */
const named = <F extends Feature>(feature: F): F => ({ ...feature, name: nextName(feature.name) });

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
  const feature = named(createEdgeFeature(selection[0], pickedEdges, FIRST_AMOUNT, style));
  apply((d) => ({ ...d, features: [...d.features, feature] }));
  editor().set({ mode: 'select', pickedEdges: [], openFeature: feature.id });
}

/** Adds a face to the picked ones, or takes it out again. */
export function pickFace(face: FaceRef): void {
  const { pickedFaces } = editor();
  const isSame = (other: FaceRef) => JSON.stringify(other) === JSON.stringify(face);
  const others = pickedFaces.filter((f) => !isSame(f));
  editor().set({ pickedFaces: others.length < pickedFaces.length ? others : [...pickedFaces, face] });
}

/** Hollows the selected part out, or tilts its sides, with the faces that are picked. */
export function changeWithFaces(kind: 'shell' | 'draft'): void {
  const { selection: [id], pickedFaces } = editor();
  const [first, ...others] = pickedFaces;
  if (!id || !first || (kind === 'draft' && !others.length)) return;
  const feature = named(kind === 'shell' ? createShell(id, pickedFaces) : createDraft(id, first, others));
  apply((d) => ({ ...d, features: [...d.features, feature] }));
  editor().set({ mode: 'select', pickedFaces: [], openFeature: feature.id });
}

/** The feature that rounds every edge of a body, if it has one. */
export const allEdgesOf = (d: Doc, bodyId: string): EdgeFeature | undefined =>
  edgeFeatures(d, bodyId).find((f) => f.edges === 'all');

/** Rounds every edge of a body; 0 makes them sharp again. */
export function roundAllEdges(bodyId: string, amount: number): void {
  const existing = allEdgesOf(doc(), bodyId);
  if (existing && amount > 0) return updateEdges(existing.id, { amount });
  if (existing) return deleteChange(existing.id);
  if (amount <= 0) return;
  const feature = named(createEdgeFeature(bodyId, 'all', amount));
  apply((d) => ({ ...d, features: [...d.features, feature] }), `${bodyId}-edges`);
}

export function updateEdges(
  id: string,
  patch: Partial<Pick<EdgeFeature, 'amount' | 'style'>>,
): void {
  const feature = findFeature(doc(), id);
  if (feature?.kind !== 'edges') return;
  const name = patch.style ? { name: nextName(EDGE_STYLES[patch.style]) } : {};
  apply(
    (d) => ({
      ...d,
      features: d.features.map((f) =>
        f.id === id ? ({ ...f, ...patch, ...name } as EdgeFeature) : f,
      ),
    }),
    `${feature.target}-edges`,
  );
}

/** Removes a feature that changes a body; the body stays. */
export function deleteChange(id: string): void {
  const feature = findFeature(doc(), id);
  if (!feature || !isChange(feature)) return;
  if (editor().openFeature === id) editor().set({ openFeature: undefined });
  apply((d) => ({ ...d, features: d.features.filter((f) => f.id !== id) }));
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
