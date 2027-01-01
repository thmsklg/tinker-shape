import { isSettled, settled, type Measure } from '../document/settle';
import { placesOf } from '../document/sketch';
import type { Doc } from '../document/types';
import { withCalculations, type Calculated } from '../document/variables';
import { call } from '../geometry/client';
import { recipeAssets } from '../geometry/recipeAssets';
import { anchorsOf, isDimension } from '../sketch/rules';
import { useDocument, wholeDoc } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { loadSolver } from './solver';

/** Asks the geometry worker. */
export const measure: Measure = {
  box: (recipe, assets) => call('box', { recipe }, recipeAssets([recipe], assets)),
  face: (recipe, face, assets) => call('face', { recipe, face }, recipeAssets([recipe], assets)),
  edge: (recipe, edge, assets) => call('edge', { recipe, edge }, recipeAssets([recipe], assets)),
  solve: async (sketch) => (await loadSolver()).solve(sketch)?.sketch,
};

type Step = (doc: Doc) => Doc;

interface Job {
  /** False if the design was closed before it was done. */
  run(): Promise<boolean>;
  coalesceKey?: string;
  done(isDone: boolean): void;
  failed(error: Error): void;
}

const state = () => useDocument.getState();

let waiting: Job[] = [];
let isBusy = false;

/** Does one job after the other. One with the same key as one that still waits takes its place. */
function queue(run: Job['run'], coalesceKey?: string): Promise<boolean> {
  return new Promise((done, failed) => {
    if (coalesceKey !== undefined) {
      const replaced = waiting.filter((w) => w.coalesceKey === coalesceKey);
      waiting = waiting.filter((w) => !replaced.includes(w));
      replaced.forEach((w) => w.done(false));
    }
    waiting.push({ run, coalesceKey, done, failed });
    if (!isBusy) void work();
  });
}

async function work(): Promise<void> {
  isBusy = true;
  for (let next; (next = waiting.shift()); ) await next.run().then(next.done, next.failed);
  isBusy = false;
}

/** Works something out from the design, again if undo comes in between, and then shows it. */
async function replacing<T>(workOut: () => Promise<T>, show: (result: T) => void): Promise<boolean> {
  for (;;) {
    const { doc, later, loads } = state();
    const result = await workOut();
    if (state().loads !== loads) return false;
    if (state().doc !== doc || state().later !== later) continue;
    show(result);
    return true;
  }
}

/** Draws sketches anew whose dimensions have been given other values. */
async function drawnAnew({ doc, sketches }: Calculated, strict: boolean): Promise<Doc> {
  if (!sketches.size) return doc;
  const solver = await loadSolver();
  const features = doc.features.map((feature) => {
    const rules = sketches.get(feature.id);
    if (!rules || feature.kind !== 'sketch') return feature;
    const places = placesOf(feature);
    const still = feature.rules
      .flatMap((r) => (rules.includes(r.id) && isDimension(r) ? anchorsOf(feature, r) : []))
      .map((point) => ({ point, to: places.get(point)! }));
    const solved = solver.solve(feature, still) ?? solver.solve(feature);
    if (solved) return { ...feature, points: solved.sketch.points, curves: solved.sketch.curves };
    if (strict) throw new Error(`${feature.name} cannot be drawn with these dimensions`);
    return feature;
  });
  return { ...doc, features };
}

/** A design with everything worked out that follows from what it says. */
async function workedOut(doc: Doc, before: Doc, strict = true): Promise<Doc> {
  const drawn = await drawnAnew(withCalculations(doc, before, strict), strict);
  return settled(drawn, measure, { before, strict });
}

/**
 * Changes the design. What depends on the change is measured before anything is shown, so the change
 * may take a moment; changes made meanwhile wait for it, and only the last of a slider's counts.
 */
export async function commit(step: Step, coalesceKey?: string): Promise<boolean> {
  if (!isBusy) {
    const { doc, apply } = state();
    const next = withCalculations(step(doc), doc);
    if (!next.sketches.size && isSettled(next.doc, doc)) {
      apply(() => next.doc, coalesceKey);
      return true;
    }
  }
  return queue(
    () =>
      replacing(
        () => workedOut(step(state().doc), state().doc),
        (after) => state().apply(() => after, coalesceKey),
      ),
    coalesceKey,
  );
}

/** Shows the design as it was after this many steps, or all of it. */
export const rollTo = (count = Infinity): Promise<boolean> =>
  queue(() =>
    replacing(
      async () => {
        const all = wholeDoc(state());
        const doc = { ...all, features: all.features.slice(0, count) };
        // Steps that no longer fit say so themselves, so the others can still be seen.
        return { doc: await workedOut(doc, doc, false), later: all.features.slice(count) };
      },
      (version) => state().roll(version),
    ),
  );

/** Measures what a design was saved without, such as steps that were rolled back then. */
export function settleLoaded(): void {
  const { doc } = state();
  if (!isSettled(doc, doc)) void rollTo();
}

/** Changes the design and says in the status bar if that was not possible. */
export function change(step: Step, coalesceKey?: string, label = 'Changing the part'): Promise<boolean> {
  return commit(step, coalesceKey).catch((error: Error) => {
    useEditor.getState().notify(`${label} failed: ${error.message}`);
    return false;
  });
}
