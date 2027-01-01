import wasmUrl from '@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm?url';
import { SketchSolver } from '../sketch/solver';

let solver: SketchSolver | undefined;

/** Fetches the solver for sketches, which is only needed once there is one. */
export const loadSolver = async (): Promise<SketchSolver> => (solver ??= await SketchSolver.load(wasmUrl));

/** The solver, once it is there. */
export const loadedSolver = () => solver;
