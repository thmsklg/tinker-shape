import type { Vec3 } from '../document/types';
import { UI } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor, type ViewName } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { useSketch, type SketchTool } from '../state/sketchStore';
import type { Constraint } from '../sketch/rules';
import * as actions from './actions';
import { extrudeSketch, finishShapeSketch, revolveSketch } from './making';
import { deselect, hideSelection, isolateSelection, showAllParts, switchPerspective, switchXray, togglePlanes, toggleSketches } from './showing';
import { constrain, finish, openSketch, removePicked, startSketch, stepBack, toggleConstruction } from './sketching';

/** Which way an arrow key points: right and up. */
type Direction = [number, number];

interface Shortcut {
  /** As shown to the user. `Arrows` stands for all four arrow keys. */
  keys: string[];
  label: string;
  /** Only in Advanced, or only in Basic. */
  advanced?: boolean;
  basic?: boolean;
  /** Also works while a sketch is open, where most keys mean something else. */
  inSketch?: boolean;
  run(direction: Direction): void;
}

const ARROWS: Record<string, Direction> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
/** Degrees the arrow keys turn the view by. */
const TURN = { normal: 15, fine: 5, far: 90 };
const FAR = 10;
const ZOOM = 1.25;
/** Part of the view's height that one press moves it by. */
const PAN = 0.1;

const editor = () => useEditor.getState();
const view = () => editor().view;

/** Whether the arrow keys move something. In Advanced they turn the view, unless a transform is open. */
const isMoving = () => (useLook.getState().advanced ? !!actions.openTransform() : editor().selection.length > 0);

const nudgeOrTurn = (times: number, degrees: number) => ([x, y]: Direction) => {
  const step = (editor().snap || 0.1) * times;
  if (isMoving()) actions.nudge([x * step, y * step, 0]);
  else view()?.turn(x * degrees, y * degrees);
};
const raise = (times: number) => ([x, y]: Direction) => {
  const step = (editor().snap || 0.1) * times;
  const delta: Vec3 = [x * step, 0, y * step];
  if (isMoving()) actions.nudge(delta);
};

const look = (key: number, label: string, name: ViewName): Shortcut => ({
  keys: [`Shift+${key}`],
  label,
  inSketch: true,
  run: () => view()?.setView(name),
});

const pen = (key: string, label: string, tool: SketchTool): Shortcut => ({
  keys: [key],
  label,
  advanced: true,
  run: () => useSketch.getState().use(tool),
});

const rule = (key: string, label: string, kind: Constraint): Shortcut => ({
  keys: [key],
  label,
  advanced: true,
  run: () => void constrain(kind),
});

/**
 * Every shortcut, in the order of the list that shows them. Those of the Sketch group only count
 * while a sketch is open.
 */
export const SHORTCUTS = {
  Edit: {
    undo: { keys: ['Ctrl+Z'], label: 'Undo', inSketch: true, run: () => useDocument.getState().undo() },
    redo: { keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], label: 'Redo', inSketch: true, run: () => useDocument.getState().redo() },
    cut: { keys: ['Ctrl+X'], label: 'Cut', run: actions.cut },
    copy: { keys: ['Ctrl+C'], label: 'Copy', run: actions.copy },
    paste: { keys: ['Ctrl+V'], label: 'Paste', run: actions.paste },
    duplicate: { keys: ['Ctrl+D'], label: 'Duplicate', run: actions.duplicate },
    remove: { keys: ['Delete', 'Backspace'], label: 'Delete', run: actions.deleteSelection },
    selectAll: { keys: ['Ctrl+A'], label: 'Select everything', run: actions.selectAll },
    finish: { keys: ['Enter'], label: 'Apply what is picked, or close the dialog', advanced: true, inSketch: true, run: () => (editor().shapeSketch ? finishShapeSketch() : finish()) },
    deselect: {
      keys: ['Escape'],
      label: 'Leave the tool, then deselect',
      run: () =>
        editor().mode === 'select'
          ? deselect()
          : editor().set({ mode: 'select', pickedEdges: [], pickedFaces: [] }),
    },
    rename: { keys: ['Shift+N'], label: 'Rename the selected part', run: focusName },
    group: { keys: ['Ctrl+G'], label: 'Group', run: () => void actions.groupSelection('group') },
    ungroup: { keys: ['Ctrl+Shift+G'], label: 'Ungroup', run: actions.ungroupSelection },
  },
  Tools: {
    sketch: { keys: ['Shift+S'], label: 'Sketch', advanced: true, run: startSketch },
    extrude: { keys: ['Shift+E'], label: 'Extrude', advanced: true, inSketch: true, run: extrudeSketch },
    revolve: { keys: ['Shift+W'], label: 'Revolve', advanced: true, inSketch: true, run: revolveSketch },
    move: { keys: ['T'], label: 'Move with arrows', run: () => actions.chooseTool('translate') },
    rotate: { keys: ['R'], label: 'Turn with rings', run: () => actions.chooseTool('rotate') },
    mirror: { keys: ['Shift+M'], label: 'Mirror', run: () => editor().switchMode('mirror') },
    align: { keys: ['L'], label: 'Align', run: () => editor().switchMode('align') },
    edges: { keys: ['Shift+F'], label: 'Fillet', advanced: true, run: () => editor().switchMode('edges') },
    workplane: { keys: ['W'], label: 'Workplane', basic: true, run: () => editor().switchMode('workplane') },
    ruler: { keys: ['[', 'M'], label: 'Ruler', run: () => editor().switchMode('ruler') },
    ground: { keys: ['D'], label: 'Place on ground', run: () => void actions.placeOnGround() },
    hole: {
      keys: ['H'],
      label: 'Switch between solid and hole',
      run: () => actions.updateSelection({ hole: !actions.selectedBodies().every((b) => b.hole) }),
    },
    nudge: { keys: ['Arrows'], label: 'Nudge the selection', basic: true, run: nudgeOrTurn(1, TURN.normal) },
    nudgeFar: { keys: ['Shift+Arrows'], label: 'Nudge ten times as far', basic: true, run: nudgeOrTurn(FAR, TURN.far) },
    raise: { keys: ['Alt+Arrows'], label: 'Nudge up or down', run: raise(1) },
    raiseFar: { keys: ['Alt+Shift+Arrows'], label: 'Up or down, ten times as far', run: raise(FAR) },
  },
  Sketch: {
    line: pen('L', 'Line', 'line'),
    corner: pen('G', 'Rectangle from a corner', 'corner'),
    centre: pen('R', 'Rectangle from the middle', 'centre'),
    circle: pen('C', 'Circle', 'circle'),
    arc: pen('A', 'Arc', 'arc'),
    edge: pen('U', 'Use an edge of a part', 'edge'),
    dimension: pen('D', 'Dimension', 'dimension'),
    trim: pen('M', 'Trim: take a piece away', 'trim'),
    extend: pen('X', 'Extend to the next curve', 'extend'),
    offset: pen('O', 'Offset: draw it once more at a distance', 'offset'),
    round: pen('Shift+F', 'Round a corner', 'round'),
    construction: { keys: ['Q'], label: 'Construction line, or back', advanced: true, run: toggleConstruction },
    coincident: rule('I', 'Coincident', 'coincident'),
    horizontal: rule('H', 'Horizontal', 'horizontal'),
    vertical: rule('V', 'Vertical', 'vertical'),
    parallel: rule('B', 'Parallel', 'parallel'),
    perpendicular: rule('Shift+L', 'Perpendicular', 'perpendicular'),
    equal: rule('E', 'Equal', 'equal'),
    tangent: rule('T', 'Tangent', 'tangent'),
    create: { keys: ['Enter'], label: 'Make the shape from the outline', basic: true, run: finishShapeSketch },
    removePicked: { keys: ['Delete', 'Backspace'], label: 'Delete what is picked', run: () => removePicked() },
    stepBack: { keys: ['Escape'], label: 'End the line, then the tool or the Sketch extrusion', run: stepBack },
  },
  View: {
    fit: { keys: ['F'], label: 'Fit the design in the view', inSketch: true, run: () => view()?.setView('fit') },
    zoomOut: { keys: ['Z'], label: 'Zoom out', inSketch: true, run: () => view()?.zoom(ZOOM) },
    zoomIn: { keys: ['Shift+Z'], label: 'Zoom in', inSketch: true, run: () => view()?.zoom(1 / ZOOM) },
    front: look(1, 'From the front', 'front'),
    back: look(2, 'From the back', 'back'),
    left: look(3, 'From the left', 'left'),
    right: look(4, 'From the right', 'right'),
    top: look(5, 'From the top', 'top'),
    bottom: look(6, 'From the bottom', 'bottom'),
    isometric: look(7, 'Isometric', 'isometric'),
    perspective: { keys: ['Shift+P'], label: 'With or without perspective', inSketch: true, run: switchPerspective },
    xray: { keys: ['Shift+X'], label: 'X-ray, or back', inSketch: true, run: switchXray },
    // Handled by the nudge keys above, which turn the view when nothing is selected.
    turn: { keys: ['Arrows'], label: 'Turn, with nothing selected', basic: true, run: () => {} },
    turnFar: { keys: ['Shift+Arrows'], label: 'Turn by 90°, with nothing selected', basic: true, run: () => {} },
    turnOrNudge: {
      keys: ['Arrows'],
      label: 'Turn, or nudge with a transform open',
      advanced: true,
      inSketch: true,
      run: nudgeOrTurn(1, TURN.normal),
    },
    turnOrNudgeFar: {
      keys: ['Shift+Arrows'],
      label: 'Turn by 90°, or nudge ten times as far',
      advanced: true,
      inSketch: true,
      run: nudgeOrTurn(FAR, TURN.far),
    },
    turnFine: {
      keys: ['Ctrl+Arrows'],
      label: 'Turn a little',
      inSketch: true,
      run: ([x, y]: Direction) => view()?.turn(x * TURN.fine, y * TURN.fine),
    },
    pan: {
      keys: ['Ctrl+Shift+Arrows'],
      label: 'Move the view',
      inSketch: true,
      run: ([x, y]: Direction) => view()?.pan(x * PAN, y * PAN),
    },
    straight: { keys: ['N'], label: 'Look straight at the sketch, face or plane, then from behind', advanced: true, inSketch: true, run: () => view()?.lookStraight() },
    planes: { keys: ['P'], label: 'Show or hide the planes', advanced: true, inSketch: true, run: togglePlanes },
    hide: { keys: ['Y'], label: 'Hide the selected parts', advanced: true, run: hideSelection },
    sketches: { keys: ['Shift+H'], label: 'Show or hide the sketches', advanced: true, run: toggleSketches },
    isolate: { keys: ['Shift+I'], label: 'Show only the selected parts', advanced: true, run: isolateSelection },
    showAll: { keys: ['Shift+Y'], label: 'Show all parts', advanced: true, run: showAllParts },
    sidebar: {
      keys: ['Ctrl+B'],
      label: 'Show or hide the left panel',
      inSketch: true,
      run: () => useLook.setState((s) => ({ sidebar: !s.sidebar })),
    },
    help: { keys: ['?'], label: 'This list', inSketch: true, run: () => void showShortcuts() },
  },
} satisfies Record<string, Record<string, Shortcut>>;

type Groups = typeof SHORTCUTS;
export type ShortcutId = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups];

const GROUPS = Object.entries(SHORTCUTS) as [string, Record<string, Shortcut>][];
const BY_ID = Object.assign({}, ...Object.values(SHORTCUTS)) as Record<ShortcutId, Shortcut>;

/** These shortcuts by their keys. Basic and Advanced can have different ones on the same key. */
function byKeys(shortcuts: Shortcut[]): Map<string, Shortcut[]> {
  const found = new Map<string, Shortcut[]>();
  for (const shortcut of shortcuts) {
    for (const keys of shortcut.keys) found.set(keys, [...(found.get(keys) ?? []), shortcut]);
  }
  return found;
}
const { Sketch, ...others } = SHORTCUTS as Record<string, Record<string, Shortcut>>;
const OUTSIDE = Object.values(others).flatMap((group) => Object.values(group));
const BY_KEYS = byKeys(OUTSIDE);
const BY_SKETCH_KEYS = byKeys([...Object.values(Sketch), ...OUTSIDE.filter((s) => s.inSketch)]);

const SHORT_NAMES: Record<string, string> = { Escape: 'Esc', Delete: 'Del', Arrows: 'Arrow keys' };
const shown = (keys: string) => keys.replace(/[A-Za-z]+$/, (key) => SHORT_NAMES[key] ?? key);

/** The key of a shortcut, as shown. */
export const keysFor = (id: ShortcutId) => shown(BY_ID[id].keys[0]);

const isOffered = ({ advanced, basic }: Shortcut) => (useLook.getState().advanced ? !basic : !advanced);

/** A tooltip that names the shortcut too, if it has one here: "Mirror (Shift+M)". */
export const withKeys = (label: string, id: ShortcutId) => (BY_ID[id].basic && !isOffered(BY_ID[id]) ? label : `${label} (${keysFor(id)})`);

/** Whether a click or drag adds to what is selected: with Ctrl (Cmd on a Mac) or Shift. */
export const addsToSelection = (event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) =>
  event.ctrlKey || event.metaKey || event.shiftKey;

/** The keys held down, written like `Shortcut.keys`. */
export function keysOf(event: KeyboardEvent): string {
  // Many keyboards type [ with AltGr, which Windows reports as Ctrl+Alt.
  const isAltGr = event.getModifierState('AltGraph');
  const digit = /^Digit(\d)$/.exec(event.code)?.[1];
  // Shift+1 types another sign on every keyboard, so digits go by the key itself.
  const key = event.shiftKey && digit ? digit : event.key in ARROWS ? 'Arrows' : event.key;
  // Signs such as ? need Shift on some keyboards only, so there it does not count.
  const isSign = key.length === 1 && !/[\p{L}\d]/u.test(key);
  return [
    (event.ctrlKey || event.metaKey) && !isAltGr && 'Ctrl',
    event.altKey && !isAltGr && 'Alt',
    event.shiftKey && !isSign && 'Shift',
    key.length === 1 ? key.toUpperCase() : key,
  ].filter(Boolean).join('+');
}

/** Whether the focus was last moved with Tab, not by clicking. */
let isTabbing = false;
const handlePointer = () => void (isTabbing = false);

function handleKey(event: KeyboardEvent): void {
  // A switch takes no text, so the keys go on working after one was clicked.
  if ((event.target as HTMLElement).closest('input:not([type=checkbox]), textarea, #modal')) return;
  // Enter presses a button that was reached with Tab. One that was clicked also keeps the focus, but is done with.
  if (event.key === 'Tab') isTabbing = true;
  if (event.key === 'Enter' && isTabbing && (event.target as HTMLElement).closest('button, summary, a')) return;
  const shortcut = (openSketch() ? BY_SKETCH_KEYS : BY_KEYS).get(keysOf(event))?.find(isOffered);
  if (!shortcut) return;
  event.preventDefault();
  shortcut.run(ARROWS[event.key] ?? [0, 0]);
}

/** Turns the shortcuts on, until the returned function is called. */
export function startShortcuts(): () => void {
  window.addEventListener('keydown', handleKey);
  window.addEventListener('pointerdown', handlePointer, true);
  return () => {
    window.removeEventListener('keydown', handleKey);
    window.removeEventListener('pointerdown', handlePointer, true);
  };
}

/** Puts the cursor into the name of the one selected part. */
function focusName(): void {
  document.querySelector<HTMLInputElement>('.ts-part-name input')?.focus();
}

export async function showShortcuts(): Promise<void> {
  const row = ({ keys, label }: Shortcut) =>
    `<li><span>${label}</span>${keys.map((k) => `<kbd>${shown(k)}</kbd>`).join(' ')}</li>`;
  const section = ([title, group]: (typeof GROUPS)[number]) =>
    `<section><h3>${title}</h3><ul>${Object.values(group).filter(isOffered).map(row).join('')}</ul></section>`;
  await UI.openDialog({
    title: 'Keyboard shortcuts',
    html: `<div class="ts-shortcuts">${GROUPS.map(section).join('')}</div>`,
    actions: [{ label: 'Close', value: null }],
  });
}
