import { create } from 'zustand';
import type { DrawTool, Spot } from '../sketch/draw';

/** Tools that change curves which are there already. */
export type EditTool = 'trim' | 'extend' | 'offset' | 'round';

/** `edge` takes an edge of a part into the sketch. */
export type SketchTool = 'pick' | 'dimension' | 'edge' | DrawTool | EditTool;

const EDIT_TOOLS: readonly SketchTool[] = ['trim', 'extend', 'offset', 'round'];
export const isEditTool = (tool: SketchTool): tool is EditTool => EDIT_TOOLS.includes(tool);

/** The state of the sketch that is being drawn. Which one that is, is the editor's open feature. */
interface SketchState {
  tool: SketchTool;
  /** Where the current tool has been clicked so far. */
  clicks: Spot[];
  /** Ids of the points and curves that the next constraint or dimension is for. */
  picked: string[];
  set(patch: Partial<Omit<SketchState, 'set' | 'use'>>): void;
  use(tool: SketchTool): void;
}

export const useSketch = create<SketchState>()((set) => ({
  tool: 'pick',
  clicks: [],
  picked: [],
  set: (patch) => set(patch),
  use: (tool) => set((s) => ({ tool, clicks: [], picked: tool === 'dimension' ? s.picked : [] })),
}));
