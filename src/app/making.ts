import { Vector3 } from 'three';
import { createExtrusion, createLoft, createRevolve, createSweep, SKETCH_SHAPE_COLOUR } from '../document/factory';
import { findBody, findSketch, madeFrom, parentOf, visibleBodies } from '../document/features';
import { ungroup, withGroup } from '../document/operations';
import { pathOf, profileOf } from '../document/sketch';
import type { Body, Doc, Extrusion, Group, GroupOp, Made, Repeat, SketchFeature } from '../document/types';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { GROUP_NAMES, patchFeature } from './actions';
import { change } from './commit';
import { nextName } from './naming';
import { finishSketch, openSketch } from './sketching';

/** What a body made from a sketch does to the part it meets. */
export type Result = 'new' | 'add' | 'remove' | 'intersect';

const OPS: Record<Exclude<Result, 'new'>, GroupOp> = { add: 'union', remove: 'subtract', intersect: 'intersect' };

const doc = () => useDocument.getState().doc;
const editor = () => useEditor.getState();

const say = (message: string) => editor().notify(message);

/** Sketches that nothing has been made from yet; the open one counts as the last. */
function unusedSketches(): SketchFeature[] {
  const open = openSketch();
  const unused = doc().features.filter((f) => f.kind === 'sketch' && !madeFrom(doc(), f.id).length && f.id !== open?.id);
  return [...unused.flatMap((f) => findSketch(doc(), f.id) ?? []), ...(open ? [open] : [])];
}

async function add(body: Made): Promise<void> {
  finishSketch();
  const isAdded = await change((d) => ({ ...d, features: [...d.features, body] }), undefined, body.name);
  if (!isAdded) return;
  say('');
  editor().select([body.id]);
  // Seen straight on, as it was drawn, it would have no depth.
  editor().view?.setView('isometric');
}

/** The open sketch or the last unused one, if it has an outline to make something from. */
function outlineFor(tool: string): SketchFeature | undefined {
  const sketch = unusedSketches().at(-1);
  if (!sketch) say(`Draw a sketch first, then choose ${tool}.`);
  const problem = sketch && profileOf(sketch).problem;
  if (problem) say(`Nothing to make a part from: ${problem}.`);
  return problem ? undefined : sketch;
}

/** Gives a sketch a depth. */
export function extrudeSketch(): void {
  const sketch = outlineFor('Extrude');
  if (sketch) void add(createExtrusion(sketch.id, nextName('Extrude')));
}

/** Makes the part from what was drawn for the Sketch extrusion shape. The editor stays open if that is not possible. */
export function finishShapeSketch(): void {
  const sketch = openSketch();
  if (!sketch) return;
  const { problem } = profileOf(sketch);
  if (problem) return say(`Nothing to make a shape from: ${problem}.`);
  void add({ ...createExtrusion(sketch.id, nextName('Sketch extrusion')), color: SKETCH_SHAPE_COLOUR });
}

/** What an outline is most likely meant to be turned around: a construction line, else a free axis. */
function likelyAxis(sketch: SketchFeature): string {
  const line = sketch.curves.find((c) => c.kind === 'line' && c.construction);
  if (line) return line.id;
  const { center, size } = profileOf(sketch);
  return Math.abs(center[0]) >= size[0] / 2 ? 'up' : 'across';
}

export function revolveSketch(): void {
  const sketch = outlineFor('Revolve');
  if (sketch) void add(createRevolve(sketch.id, likelyAxis(sketch), nextName('Revolve')));
}

const isOutline = (sketch: SketchFeature) => !profileOf(sketch).problem;

/** Leads the outline of one sketch along the lines of another. */
export function sweepSketch(): void {
  const sketches = unusedSketches();
  const outline = sketches.find(isOutline);
  const path = sketches.findLast((s) => s !== outline && pathOf(s).length > 0);
  if (!outline || !path) return say('Draw two sketches first: an outline, and the lines to lead it along.');
  void add(createSweep(outline.id, path.id, nextName('Sweep')));
}

export function loftSketches(): void {
  const outlines = unusedSketches().filter(isOutline);
  if (outlines.length < 2) return say('Draw two or more sketches with an outline first, on different planes.');
  void add(createLoft(outlines.map((s) => s.id), nextName('Loft')));
}

/** Changes settings of a body made from sketches. */
export const updateMade = (id: string, patch: object) => patchFeature(id, patch);

const FIRST_REPEATS: Record<Repeat['kind'], { name: string; repeat: Repeat }> = {
  line: { name: 'Linear pattern', repeat: { kind: 'line', rows: [{ axis: 0, distance: 30, count: 3 }] } },
  circle: { name: 'Circular pattern', repeat: { kind: 'circle', axis: 2, angle: 360, count: 6 } },
  mirror: { name: 'Mirror', repeat: { kind: 'mirror', axis: 0, at: 0 } },
};
/** Left between a part and its first copy (mm). */
const GAP = 5;

/** Repeats the selected part. One that is combined with others is repeated before that happens. */
export async function repeatSelection(kind: Repeat['kind']): Promise<void> {
  const [id, ...others] = editor().selection;
  const body = id && findBody(doc(), id);
  if (!body || others.length) return say('Select one part first, then choose a pattern.');
  const { repeat } = FIRST_REPEATS[kind];
  const name = nextName(FIRST_REPEATS[kind].name);
  const fitting: Repeat = repeat.kind === 'line'
    ? { ...repeat, rows: [{ ...repeat.rows[0], distance: Math.ceil(body.size[0]) + GAP }] } : repeat;
  let made = '';
  const step = (d: Doc) => {
    const result = withGroup(d, { op: 'pattern', inputs: [id], name, repeat: fitting });
    made = result.id;
    return result.doc;
  };
  if (await change(step, undefined, name)) editor().select([made]);
}

const patched = (id: string, patch: Partial<Extrusion>) => (d: Doc): Doc => ({
  ...d, features: d.features.map((f) => (f.id === id ? ({ ...f, ...patch } as Extrusion) : f)),
});

/** The group that joins an extrusion to one other part, as its settings make it. */
function joint(d: Doc, id: string) {
  const parent = parentOf(d, id);
  const isJoint = parent?.kind === 'group' && parent.inputs.length === 2 && parent.inputs[1] === id;
  return isJoint && !parentOf(d, parent.id) ? parent : undefined;
}

export function resultOf(d: Doc, id: string): { result?: Result; target?: string } {
  const group = joint(d, id);
  if (!group) return { result: parentOf(d, id) ? undefined : 'new' };
  const found = Object.entries(OPS).find(([, op]) => op === group.op);
  return { result: found?.[0] as Result | undefined, target: group.inputs[0] };
}

/** The parts an extrusion could change. */
export const targetsFor = (d: Doc, id: string): Body[] => {
  const group = joint(d, id);
  const joined = group && findBody(d, group.inputs[0]);
  const others = visibleBodies(d).filter((b) => b.id !== id && b.id !== group?.id && !b.hole);
  return joined ? [joined, ...others] : others;
};

/** Whether a part lies on the other side of the sketch than the extrusion goes. */
function isBehind(d: Doc, body: Extrusion, target: Body): boolean {
  const plane = findSketch(d, body.sketch)?.plane;
  if (!plane) return false;
  const from = new Vector3(...target.position).sub(new Vector3(...plane.origin));
  return from.dot(new Vector3(...plane.normal)) < 0 !== !!body.reverse;
}

/** Makes an extrusion a part of its own, or adds it to, takes it from or overlaps it with another. */
export async function setResult(id: string, result: Result, targetId?: string): Promise<void> {
  const step = (start: Doc): Doc => {
    const group = joint(start, id);
    if (group && result !== 'new' && (!targetId || targetId === group.inputs[0])) {
      // Only what the joint does changes, so what was done to it since stays.
      return { ...start, features: start.features.map((f) => (f.id === group.id ? { ...f, op: OPS[result] } as Group : f)) };
    }
    const apart = group ? ungroup(start, group.id) : start;
    const body = findBody(apart, id);
    const target = targetId ?? group?.inputs[0] ?? targetsFor(apart, id).at(-1)?.id;
    if (!body || result === 'new') return apart;
    const other = target && findBody(apart, target);
    if (!other) throw new Error('there is no other part yet');
    // Cutting away from a part would do nothing, so it starts out towards it.
    const turn = body.kind === 'extrude' && !group && result !== 'add' && isBehind(apart, body, other);
    const ready = turn ? patched(id, { reverse: !body.reverse })(apart) : apart;
    const op = OPS[result];
    return withGroup(ready, { op, inputs: [other.id, id], name: GROUP_NAMES[op] }).doc;
  };
  const { name } = findBody(doc(), id)!;
  if (await change(step, undefined, name)) editor().select([id]);
}
