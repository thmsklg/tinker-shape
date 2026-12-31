import { create } from 'zustand';
import type { EdgeRef, Feature, Vec3 } from '../document/types';

export type Tool = 'translate' | 'rotate';
export type Mode = 'select' | 'workplane' | 'ruler' | 'mirror' | 'align' | 'edges';

export interface Workplane {
  origin: Vec3;
  normal: Vec3;
}

export const GROUND: Workplane = { origin: [0, 0, 0], normal: [0, 0, 1] };

/** The planes every design has. */
export const PLANES: { name: string; plane: Workplane }[] = [
  { name: 'Top', plane: GROUND },
  { name: 'Front', plane: { origin: [0, 0, 0], normal: [0, -1, 0] } },
  { name: 'Right', plane: { origin: [0, 0, 0], normal: [1, 0, 0] } },
];

export type ViewName =
  | 'home' | 'fit' | 'top' | 'bottom' | 'front' | 'back' | 'right' | 'left' | 'isometric';

/** What can be done to the camera from outside the 3D view. Right and up are the user's. */
export interface ViewControls {
  setView(name: ViewName): void;
  /** Turns the design, in degrees. */
  turn(right: number, up: number): void;
  /** Moves the design, in parts of the view's height. */
  pan(right: number, up: number): void;
  /** Changes the distance; above 1 is further away. */
  zoom(factor: number): void;
}

/** Copied bodies with everything they are made from. */
export interface Clipboard {
  bodyIds: string[];
  features: Feature[];
  /** Cut, so the first paste puts them back where they were. */
  wasCut?: boolean;
}

export const EMPTY_CLIPBOARD: Clipboard = { bodyIds: [], features: [] };

interface EditorState {
  /** Ids of the selected bodies. */
  selection: string[];
  /** Edges picked in edge mode, all on the one selected body. */
  pickedEdges: EdgeRef[];
  /** Id of the edge feature whose settings are open; its body is then the selected one. */
  openEdges?: string;
  tool: Tool;
  mode: Mode;
  /** Grid snapping step in mm; 0 turns it off. */
  snap: number;
  /** Rotation snapping step in degrees; 0 turns it off. */
  angleSnap: number;
  workplane: Workplane;
  clipboard: Clipboard;
  /** The camera, while a 3D view is open. */
  view?: ViewControls;
  /** What went wrong with features of the design, by feature id. */
  problems: Record<string, string>;
  message: string;
  saveState: 'saved' | 'saving' | 'error';
  select(ids: string[]): void;
  toggle(id: string): void;
  /** Turns a mode on, or back to selecting if it was on already. */
  switchMode(mode: Mode): void;
  set(patch: Partial<EditorState>): void;
  notify(message: string): void;
}

export const useEditor = create<EditorState>()((set) => ({
  selection: [],
  pickedEdges: [],
  tool: 'translate',
  mode: 'select',
  snap: 1,
  angleSnap: 15,
  workplane: GROUND,
  clipboard: EMPTY_CLIPBOARD,
  problems: {},
  message: '',
  saveState: 'saved',
  select: (selection) => set({ selection, pickedEdges: [], openEdges: undefined }),
  toggle: (id) =>
    set((s) => ({
      pickedEdges: [],
      openEdges: undefined,
      selection: s.selection.includes(id)
        ? s.selection.filter((x) => x !== id)
        : [...s.selection, id],
    })),
  switchMode: (mode) =>
    set((s) => ({ mode: s.mode === mode ? 'select' : mode, pickedEdges: [], openEdges: undefined })),
  set: (patch) => set(patch),
  notify: (message) => set({ message }),
}));
