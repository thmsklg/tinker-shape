import type { Vec3 } from '../document/types';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import * as actions from './actions';

export function handleKey(event: KeyboardEvent): void {
  const target = event.target as HTMLElement;
  if (target.closest('input, textarea, #modal')) return;

  const editor = useEditor.getState();
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  const step = (editor.snap || 0.1) * (event.shiftKey ? 10 : 1);
  const nudge = (delta: Vec3) => () => actions.nudge(delta);

  const { undo, redo } = useDocument.getState();
  const withCommand: Record<string, () => void> = {
    z: event.shiftKey ? redo : undo,
    y: redo,
    c: actions.copy,
    v: actions.paste,
    d: actions.duplicate,
    a: actions.selectAll,
    g: event.shiftKey ? actions.ungroupSelection : () => void actions.groupSelection('group'),
  };
  const plain: Record<string, () => void> = {
    delete: actions.deleteSelection,
    backspace: actions.deleteSelection,
    escape: () => (editor.mode === 'select' ? editor.select([]) : editor.set({ mode: 'select', pickedEdges: [] })),
    t: () => editor.set({ tool: 'translate', mode: 'select' }),
    r: () => editor.set({ tool: 'rotate', mode: 'select' }),
    d: () => void actions.placeOnGround(),
    f: () => editor.switchMode('mirror'),
    l: () => editor.switchMode('align'),
    ...(useLook.getState().advanced && { e: () => editor.switchMode('edges') }),
    w: () => editor.switchMode('workplane'),
    m: () => editor.switchMode('ruler'),
    h: () => actions.updateSelection({ hole: !actions.selectedBodies().every((b) => b.hole) }),
    arrowleft: nudge([-step, 0, 0]),
    arrowright: nudge([step, 0, 0]),
    arrowup: event.altKey ? nudge([0, 0, step]) : nudge([0, step, 0]),
    arrowdown: event.altKey ? nudge([0, 0, -step]) : nudge([0, -step, 0]),
  };

  const action = (command ? withCommand : plain)[key];
  if (!action) return;
  event.preventDefault();
  action();
}
