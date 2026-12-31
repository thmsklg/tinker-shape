import type { Vec3 } from '../document/types';
import { UI } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor, type ViewName } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import * as actions from './actions';

/** Which way an arrow key points: right and up. */
type Direction = [number, number];

interface Shortcut {
  /** As shown to the user. `Arrows` stands for all four arrow keys. */
  keys: string[];
  label: string;
  advanced?: boolean;
  run(direction: Direction): void;
}

const ARROWS: Record<string, Direction> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
/** Degrees the arrow keys turn the view by, as in Onshape. */
const TURN = { normal: 15, fine: 5, far: 90 };
const FAR = 10;
const ZOOM = 1.25;
/** Part of the view's height that one press moves it by. */
const PAN = 0.1;

const editor = () => useEditor.getState();
const view = () => editor().view;

/** The arrow keys move what is selected, and turn the view when nothing is. */
const nudgeOrTurn = (times: number, degrees: number) => ([x, y]: Direction) => {
  const step = (editor().snap || 0.1) * times;
  if (editor().selection.length) actions.nudge([x * step, y * step, 0]);
  else view()?.turn(x * degrees, y * degrees);
};
const raise = (times: number) => ([x, y]: Direction) => {
  const step = (editor().snap || 0.1) * times;
  const delta: Vec3 = [x * step, 0, y * step];
  if (editor().selection.length) actions.nudge(delta);
};

const look = (key: number, label: string, name: ViewName): Shortcut => ({
  keys: [`Shift+${key}`],
  label,
  run: () => view()?.setView(name),
});

/**
 * Every shortcut, in the order of the list that shows them. The keys are Onshape's wherever it has
 * the same tool; its sketch keys (L, D, H, T and so on) only count inside a sketch there.
 */
export const SHORTCUTS = {
  Edit: {
    undo: { keys: ['Ctrl+Z'], label: 'Undo', run: () => useDocument.getState().undo() },
    redo: { keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], label: 'Redo', run: () => useDocument.getState().redo() },
    cut: { keys: ['Ctrl+X'], label: 'Cut', run: actions.cut },
    copy: { keys: ['Ctrl+C'], label: 'Copy', run: actions.copy },
    paste: { keys: ['Ctrl+V'], label: 'Paste', run: actions.paste },
    duplicate: { keys: ['Ctrl+D'], label: 'Duplicate', run: actions.duplicate },
    remove: { keys: ['Delete', 'Backspace'], label: 'Delete', run: actions.deleteSelection },
    selectAll: { keys: ['Ctrl+A'], label: 'Select everything', run: actions.selectAll },
    deselect: {
      keys: ['Escape'],
      label: 'Leave the tool, then deselect',
      run: () =>
        editor().mode === 'select'
          ? editor().select([])
          : editor().set({ mode: 'select', pickedEdges: [] }),
    },
    rename: { keys: ['Shift+N'], label: 'Rename the selected part', run: focusName },
    group: { keys: ['Ctrl+G'], label: 'Group', run: () => void actions.groupSelection('group') },
    ungroup: { keys: ['Ctrl+Shift+G'], label: 'Ungroup', run: actions.ungroupSelection },
  },
  Tools: {
    move: { keys: ['T'], label: 'Move', run: () => editor().set({ tool: 'translate', mode: 'select' }) },
    rotate: { keys: ['R'], label: 'Rotate', run: () => editor().set({ tool: 'rotate', mode: 'select' }) },
    mirror: { keys: ['Shift+M'], label: 'Mirror', run: () => editor().switchMode('mirror') },
    align: { keys: ['L'], label: 'Align', run: () => editor().switchMode('align') },
    edges: { keys: ['Shift+F'], label: 'Round edges', advanced: true, run: () => editor().switchMode('edges') },
    workplane: { keys: ['W'], label: 'Workplane', run: () => editor().switchMode('workplane') },
    ruler: { keys: ['[', 'M'], label: 'Ruler', run: () => editor().switchMode('ruler') },
    ground: { keys: ['D'], label: 'Place on ground', run: () => void actions.placeOnGround() },
    hole: {
      keys: ['H'],
      label: 'Switch between solid and hole',
      run: () => actions.updateSelection({ hole: !actions.selectedBodies().every((b) => b.hole) }),
    },
    nudge: { keys: ['Arrows'], label: 'Nudge the selection', run: nudgeOrTurn(1, TURN.normal) },
    nudgeFar: { keys: ['Shift+Arrows'], label: 'Nudge ten times as far', run: nudgeOrTurn(FAR, TURN.far) },
    raise: { keys: ['Alt+Arrows'], label: 'Nudge up or down', run: raise(1) },
    raiseFar: { keys: ['Alt+Shift+Arrows'], label: 'Up or down, ten times as far', run: raise(FAR) },
  },
  View: {
    fit: { keys: ['F'], label: 'Fit the design in the view', run: () => view()?.setView('fit') },
    zoomOut: { keys: ['Z'], label: 'Zoom out', run: () => view()?.zoom(ZOOM) },
    zoomIn: { keys: ['Shift+Z'], label: 'Zoom in', run: () => view()?.zoom(1 / ZOOM) },
    front: look(1, 'From the front', 'front'),
    back: look(2, 'From the back', 'back'),
    left: look(3, 'From the left', 'left'),
    right: look(4, 'From the right', 'right'),
    top: look(5, 'From the top', 'top'),
    bottom: look(6, 'From the bottom', 'bottom'),
    isometric: look(7, 'Isometric', 'isometric'),
    // Handled by the nudge keys above, which turn the view when nothing is selected.
    turn: { keys: ['Arrows'], label: 'Turn, with nothing selected', run: () => {} },
    turnFar: { keys: ['Shift+Arrows'], label: 'Turn by 90°, with nothing selected', run: () => {} },
    turnFine: {
      keys: ['Ctrl+Arrows'],
      label: 'Turn a little',
      run: ([x, y]: Direction) => view()?.turn(x * TURN.fine, y * TURN.fine),
    },
    pan: {
      keys: ['Ctrl+Shift+Arrows'],
      label: 'Move the view',
      run: ([x, y]: Direction) => view()?.pan(x * PAN, y * PAN),
    },
    sidebar: {
      keys: ['Ctrl+B'],
      label: 'Show or hide the left panel',
      run: () => useLook.setState((s) => ({ sidebar: !s.sidebar })),
    },
    help: { keys: ['?'], label: 'This list', run: () => void showShortcuts() },
  },
} satisfies Record<string, Record<string, Shortcut>>;

type Groups = typeof SHORTCUTS;
type ShortcutId = { [G in keyof Groups]: keyof Groups[G] }[keyof Groups];

const GROUPS = Object.entries(SHORTCUTS) as [string, Record<string, Shortcut>][];
const BY_ID = Object.assign({}, ...Object.values(SHORTCUTS)) as Record<ShortcutId, Shortcut>;
const BY_KEYS = new Map<string, Shortcut>();
for (const [, group] of GROUPS) {
  for (const shortcut of Object.values(group)) {
    for (const keys of shortcut.keys) if (!BY_KEYS.has(keys)) BY_KEYS.set(keys, shortcut);
  }
}

const SHORT_NAMES: Record<string, string> = { Escape: 'Esc', Delete: 'Del', Arrows: 'Arrow keys' };
const shown = (keys: string) => keys.replace(/[A-Za-z]+$/, (key) => SHORT_NAMES[key] ?? key);

/** A tooltip that names the shortcut too: "Mirror (Shift+M)". */
export const withKeys = (label: string, id: ShortcutId) => `${label} (${shown(BY_ID[id].keys[0])})`;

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

export function handleKey(event: KeyboardEvent): void {
  if ((event.target as HTMLElement).closest('input, textarea, #modal')) return;
  const shortcut = BY_KEYS.get(keysOf(event));
  if (!shortcut || (shortcut.advanced && !useLook.getState().advanced)) return;
  event.preventDefault();
  shortcut.run(ARROWS[event.key] ?? [0, 0]);
}

/** Puts the cursor into the name of the one selected part. */
function focusName(): void {
  document.querySelector<HTMLInputElement>('.ts-part-name input')?.focus();
}

export async function showShortcuts(): Promise<void> {
  const isShown = (s: Shortcut) => !s.advanced || useLook.getState().advanced;
  const row = ({ keys, label }: Shortcut) =>
    `<li><span>${label}</span>${keys.map((k) => `<kbd>${shown(k)}</kbd>`).join(' ')}</li>`;
  const section = ([title, group]: (typeof GROUPS)[number]) =>
    `<section><h3>${title}</h3><ul>${Object.values(group).filter(isShown).map(row).join('')}</ul></section>`;
  await UI.openDialog({
    title: 'Keyboard shortcuts',
    html: `<div class="ts-shortcuts">${GROUPS.map(section).join('')}</div>`,
    actions: [{ label: 'Close', value: null }],
  });
}
