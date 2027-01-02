import { create } from 'zustand';
import type { EdgeRef, FaceRef, Feature, SketchFeature, SketchPlane, Support } from '../document/types';

export type Tool = 'translate' | 'rotate';
export type Mode =
  | 'select' | 'workplane' | 'ruler' | 'mirror' | 'align' | 'edges' | 'sketch'
  /** Picking faces: one to sketch on, those to open a hollow part at, those to tilt. */
  | 'plane' | 'shell' | 'draft';

export const PICKS_FACES: readonly Mode[] = ['plane', 'shell', 'draft'];

/** Where new things are put, and the face that is on, if it is one. */
export type Workplane = SketchPlane & { on?: Support };

export const GROUND: Workplane = { origin: [0, 0, 0], normal: [0, 0, 1] };

/** The planes every design has. Top lies on the ground, but is only the workplane once it has been chosen. */
export const PLANES: { name: string; plane: Workplane }[] = [
  { name: 'Top', plane: { ...GROUND } },
  { name: 'Front', plane: { origin: [0, 0, 0], normal: [0, -1, 0] } },
  { name: 'Right', plane: { origin: [0, 0, 0], normal: [1, 0, 0] } },
];

export const ORIGIN = 'Origin';

export type ViewName =
  | 'home' | 'fit' | 'top' | 'bottom' | 'front' | 'back' | 'right' | 'left' | 'isometric';

/** What can be done to the camera from outside the 3D view. Right and up are the user's. */
export interface ViewControls {
  setView(name: ViewName): void;
  /** Looks straight at a sketch. */
  face(sketch: SketchFeature): void;
  /** The plane of the picked face, if it is one and flat. */
  pickedPlane(): Workplane | undefined;
  /** Looks straight at the open sketch, or the plane that is selected or pointed at; from behind if it does already. */
  lookStraight(): void;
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
  /** Faces picked on the selected body. */
  pickedFaces: FaceRef[];
  /**
   * Id of the change whose settings are open; the body it changes is then the selected one.
   * In the sketch mode, the sketch that is being drawn.
   */
  openFeature?: string;
  /** The open sketch, if it was started by dropping the Sketch extrusion shape and becomes a part when done. */
  shapeSketch?: string;
  /** Which handles are on: the user's choice in Basic, the open transform's in Advanced. */
  tool?: Tool;
  mode: Mode;
  /** Grid snapping step in mm; 0 turns it off. */
  snap: number;
  /** Rotation snapping step in degrees; 0 turns it off. */
  angleSnap: number;
  workplane: Workplane;
  /** What the user has shown or hidden: feature ids, and names of the default geometry. */
  visibility: Record<string, boolean>;
  /** The plane, or the origin, under the pointer: in the list or in the view. */
  hovered?: string;
  clipboard: Clipboard;
  /** The camera, while a 3D view is open. */
  view?: ViewControls;
  /** What went wrong with features of the design, by feature id. */
  problems: Record<string, string>;
  message: string;
  saveState: 'saved' | 'saving' | 'error';
  /** Whether the toolbar is being arranged instead of used. */
  customising: boolean;
  select(ids: string[]): void;
  toggle(id: string): void;
  /** Turns a mode on, or back to selecting if it was on already. */
  switchMode(mode: Mode): void;
  set(patch: Partial<EditorState>): void;
  notify(message: string): void;
}

/** Whether something is shown in the view. Some things are not, until the user asks for them. */
export const isShown = ({ visibility }: Pick<EditorState, 'visibility'>, id: string, byDefault = true) =>
  visibility[id] ?? byDefault;

export const useEditor = create<EditorState>()((set) => ({
  selection: [],
  pickedEdges: [],
  pickedFaces: [],
  mode: 'select',
  snap: 1,
  angleSnap: 15,
  workplane: GROUND,
  visibility: {},
  clipboard: EMPTY_CLIPBOARD,
  problems: {},
  message: '',
  saveState: 'saved',
  customising: false,
  select: (selection) => set({ selection, pickedEdges: [], pickedFaces: [], openFeature: undefined }),
  toggle: (id) =>
    set((s) => ({
      pickedEdges: [],
      pickedFaces: [],
      openFeature: undefined,
      selection: s.selection.includes(id)
        ? s.selection.filter((x) => x !== id)
        : [...s.selection, id],
    })),
  switchMode: (mode) =>
    set((s) => ({
      mode: s.mode === mode ? 'select' : mode,
      pickedEdges: [],
      // Faces can be picked before the tool that they are for.
      pickedFaces: s.mode === 'select' && PICKS_FACES.includes(mode) ? s.pickedFaces : [],
      openFeature: undefined,
    })),
  set: (patch) => set(patch),
  notify: (message) => set({ message }),
}));
