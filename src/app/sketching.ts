import { sameEdge } from '../document/edges';
import { createSketch, newId } from '../document/factory';
import { findBody, findSketch, madeFrom, visibleBodies } from '../document/features';
import { planeOn } from '../document/operations';
import { placesOf } from '../document/sketch';
import type { EdgeRef, Rule, SketchFeature } from '../document/types';
import { flattened, seenFrom, withEdge } from '../document/usedEdges';
import { plainNumber, ruleFormula, rulePath } from '../document/variables';
import {
  anchorsOf, constrained, dimensionFor, isDimension, withValue, without, type Constraint,
} from '../sketch/rules';
import type { Drag } from '../sketch/solver';
import { useDocument } from '../state/documentStore';
import { GROUND, useEditor, type Workplane } from '../state/editorStore';
import { useSketch } from '../state/sketchStore';
import { changeWithFaces, guard, roundPickedEdges, setFormula } from './actions';
import { change, commit, measure } from './commit';
import { nextName } from './naming';
import { loadedSolver, loadSolver } from './solver';

const doc = () => useDocument.getState().doc;
const editor = () => useEditor.getState();
const notify = (message: string) => editor().notify(message);

/** The workplane to go back to when the sketch is finished. */
let before: Workplane = GROUND;

/** The sketch that is being drawn. */
export function openSketch(): SketchFeature | undefined {
  const { mode, openFeature } = editor();
  return mode === 'sketch' && openFeature ? findSketch(doc(), openFeature) : undefined;
}

/** Starts a sketch on the picked face or the plane in use, or first asks for one where there are faces to choose from. */
export function startSketch(): void {
  const { workplane, mode, set, view } = editor();
  const face = view?.pickedPlane();
  if (mode === 'select' && face) return void sketchOn(face);
  const isAsking = mode === 'plane';
  if (!isAsking && workplane === GROUND && visibleBodies(doc()).length) {
    return set({ mode: 'plane', selection: [], openFeature: undefined, pickedFaces: [] });
  }
  void sketchOn(workplane);
}

/** Starts a sketch on a plane. One on a face stays on it, however the part changes. */
export const sketchOn = ({ on, ...plane }: Workplane) =>
  guard('Starting the sketch', async () => {
    const name = nextName('Sketch');
    // The part may have been deleted since its face was chosen.
    const sketch = on && findBody(doc(), on.body)
      ? { ...createSketch(planeOn(doc(), on.body, plane), name), on }
      : createSketch(plane, name);
    await loadSolver();
    await commit((d) => ({ ...d, features: [...d.features, sketch] }));
    enter(findSketch(doc(), sketch.id)!);
    useSketch.getState().use('line');
  });

export const editSketch = (id: string) =>
  guard('Opening the sketch', async () => {
    await loadSolver();
    const sketch = findSketch(doc(), id);
    if (!sketch) return;
    if (openSketch()) finishSketch();
    enter(sketch);
    useSketch.getState().use('pick');
  });

function enter(sketch: SketchFeature): void {
  if (editor().mode !== 'sketch') before = editor().workplane;
  editor().select([]);
  editor().set({ mode: 'sketch', openFeature: sketch.id, workplane: sketch.plane });
  editor().view?.face(sketch);
}

/** Leaves the sketch. One without anything in it is not kept. */
export function finishSketch(): void {
  const sketch = openSketch();
  if (editor().mode !== 'sketch') return;
  useSketch.getState().use('pick');
  editor().set({ mode: 'select', openFeature: undefined, shapeSketch: undefined, workplane: before });
  if (sketch && !sketch.curves.length && !madeFrom(doc(), sketch.id).length) removeSketch(sketch.id);
}

/** Enter, or the tick of the dialog: applies what is picked, or closes what is open. */
export function finish(): void {
  const { mode, pickedEdges, pickedFaces } = editor();
  if (mode === 'edges' && pickedEdges.length) return roundPickedEdges('round');
  if ((mode === 'shell' || mode === 'draft') && pickedFaces.length) return changeWithFaces(mode);
  close();
}

/** Closes the dialog. */
export function close(): void {
  finishSketch();
  editor().set({ mode: 'select' });
  editor().select([]);
}

/** Draws on a face for the Sketch extrusion shape that was dropped there. */
export async function startShapeSketch(plane: Workplane | undefined): Promise<void> {
  if (editor().mode === 'sketch') return notify('Finish the open sketch first.');
  if (!plane) return notify('Drop Sketch extrusion onto a flat face of a shape.');
  editor().set({ mode: 'select' });
  await sketchOn(plane);
  const sketch = openSketch();
  if (sketch) editor().set({ shapeSketch: sketch.id });
}

/** Leaves the editor of the Sketch extrusion shape without making anything. */
export function cancelShapeSketch(): void {
  const sketch = openSketch();
  finishSketch();
  if (!sketch) return;
  useDocument.getState().forget(sketch.id);
  // Too much was drawn for the history to reach back to before it.
  if (findSketch(doc(), sketch.id)) removeSketch(sketch.id);
}

const removeSketch = (id: string) =>
  void change((d) => ({ ...d, features: d.features.filter((f) => f.id !== id) }), undefined, 'Deleting the sketch');

export function deleteSketch(id: string): void {
  const [user] = madeFrom(doc(), id);
  if (user) return notify(`${user.name} is made from this sketch. Delete that first.`);
  if (openSketch()?.id === id) finishSketch();
  if (findSketch(doc(), id)) removeSketch(id);
}

/** Solves a changed sketch without keeping it, as while something is dragged. */
export const tryOut = (sketch: SketchFeature, drags?: Drag[]) => loadedSolver()?.solve(sketch, drags);

/**
 * Keeps a changed sketch, and whatever is made from it follows. False if its rules contradict each
 * other. What is in `still` only moves if it has to.
 */
export async function keep(
  sketch: SketchFeature,
  { hints = [], still = [] }: { hints?: Rule[]; still?: string[] } = {},
): Promise<boolean> {
  const places = placesOf(sketch);
  let solved = tryOut(sketch, still.map((point) => ({ point, to: places.get(point)! }))) ?? tryOut(sketch);
  if (!solved) return false;
  for (const hint of hints) {
    const more = tryOut({ ...solved.sketch, rules: [...solved.sketch.rules, hint] });
    if (more && (solved.redundant || !more.redundant)) solved = more;
  }
  const { sketch: next } = solved;
  await change((d) => ({
    ...d,
    // Only what is drawn has changed. Where it lies may have been worked out from a face.
    features: d.features.map((f) =>
      f.id === next.id && f.kind === 'sketch'
        ? { ...f, points: next.points, curves: next.curves, rules: next.rules, uses: next.uses } : f,
    ),
  }));
  return true;
}

/** The edge that was clicked last, and all before it. */
let taking = Promise.resolve();

/** Draws an edge of a part into the open sketch, which then follows it. */
export function takeEdge(body: string, edge: EdgeRef): Promise<void> {
  const id = openSketch()?.id;
  if (!id) return taking;
  // Each one is added to what the one before has left, or edges clicked quickly would replace each other.
  return (taking = taking.then(() => guard('Using the edge', () => drawEdge(id, body, edge))));
}

async function drawEdge(id: string, body: string, edge: EdgeRef): Promise<void> {
  const before = findSketch(doc(), id);
  // The sketch or the part may have been deleted since the click.
  if (!before || !findBody(doc(), body)) return;
  if (before.uses?.some((u) => u.body === body && sameEdge(u.edge, edge))) {
    return notify('That edge is in the sketch already.');
  }
  const { recipe, matrix } = seenFrom(doc(), id, body);
  const shape = await measure.edge(recipe, edge, doc().assets);
  if (!shape) throw new Error('only straight and round edges can be used');
  const sketch = findSketch(doc(), id);
  if (!sketch) return;
  if (await keep(withEdge(sketch, { curve: newId(), body, edge }, flattened(shape, matrix)))) notify('');
  else notify(CONFLICT);
}

const CONFLICT = 'That contradicts the constraints and dimensions that are there already.';
const REPEATED = 'That is settled by the other constraints and dimensions already.';

/** Adds rules, unless they contradict or repeat what is there. */
async function keepRules(before: SketchFeature, after: SketchFeature): Promise<boolean> {
  const [was, is] = [tryOut(before), tryOut(after)];
  if (is?.redundant && !was?.redundant) notify(REPEATED);
  else if (!(await keep(after))) notify(CONFLICT);
  else return true;
  return false;
}

export async function constrain(kind: Constraint): Promise<void> {
  const sketch = openSketch();
  if (!sketch) return;
  const { picked, set, use, tool } = useSketch.getState();
  try {
    const next = constrained(sketch, kind, picked);
    notify('');
    if (await keepRules(sketch, next)) set({ picked: [] });
  } catch (error) {
    if (tool !== 'pick') use('pick');
    notify((error as Error).message);
  }
}

/** Puts a dimension on what is picked and returns its id. */
export async function addDimension(): Promise<string | undefined> {
  const sketch = openSketch();
  if (!sketch) return undefined;
  const { picked, set } = useSketch.getState();
  try {
    const dimension = dimensionFor(sketch, picked);
    set({ picked: [] });
    notify('');
    const isKept = await keepRules(sketch, { ...sketch, rules: [...sketch.rules, dimension] });
    return isKept ? dimension.id : undefined;
  } catch (error) {
    notify((error as Error).message);
    return undefined;
  }
}

/** Gives a dimension a value, or a formula to work it out. */
export async function setDimension(id: string, text: string): Promise<void> {
  const sketch = openSketch();
  const number = plainNumber(text);
  if (!sketch) return;
  if (number === undefined || ruleFormula(sketch, id)) return setFormula(sketch.id, rulePath(id), text);
  return setValue(id, number);
}

async function setValue(id: string, value: number): Promise<void> {
  const sketch = openSketch();
  const rule = sketch?.rules.find((r) => r.id === id);
  if (!sketch || !rule || !isDimension(rule)) return;
  if (value <= 0 && rule.kind !== 'distance' && rule.kind !== 'angle') return notify('That has to be more than 0.');
  // A line grows from its start, and everything else from the line or middle it is measured at.
  const still = anchorsOf(sketch, rule);
  if (await keep(withValue(sketch, id, Math.abs(value)), { still })) notify('');
  else notify(CONFLICT);
}

/** Turns curves into construction lines, which guide others but make no outline, or back. */
export function toggleConstruction(): void {
  const sketch = openSketch();
  const { picked } = useSketch.getState();
  if (!sketch) return;
  const chosen = sketch.curves.filter((c) => picked.includes(c.id));
  if (!chosen.length) return notify('Pick one or more lines or circles first.');
  const construction = !chosen.every((c) => c.construction);
  void keep({
    ...sketch,
    curves: sketch.curves.map((c) => (chosen.includes(c) ? { ...c, construction } : c)),
  });
}

export function removePicked(ids = useSketch.getState().picked): void {
  const sketch = openSketch();
  if (!sketch || !ids.length) return;
  useSketch.getState().set({ picked: [], clicks: [] });
  void keep(without(sketch, ids));
}

/**
 * Esc: first drops the shape being drawn, then the tool, then what is picked. The drawing for the
 * Sketch extrusion shape is left instead of its tool.
 */
export function stepBack(): void {
  const { clicks, tool, set, use } = useSketch.getState();
  if (clicks.length) set({ clicks: [] });
  else if (editor().shapeSketch) cancelShapeSketch();
  else if (tool !== 'pick') use('pick');
  else set({ picked: [] });
}
