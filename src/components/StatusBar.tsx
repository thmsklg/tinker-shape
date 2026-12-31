import { withKeys } from '../app/shortcuts';
import { visibleBodies } from '../document/features';
import { Dropdown, IconButton } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { GROUND, useEditor, type Mode } from '../state/editorStore';
import { useLook } from '../state/lookStore';

const HINTS: Record<Mode, string> = {
  workplane: 'Click a face to put the workplane there, or empty space to reset it.',
  ruler: 'Click two points to measure. Esc to finish.',
  mirror: 'Click an arrow to mirror the selection along that axis. Esc to finish.',
  align: 'Select two or more shapes (Shift+click), then click a dot to line them up. Esc to finish.',
  edges: 'Click a shape, then its edges. Round or chamfer them on the right. Esc to finish.',
  select: '',
};

const SAVE_STATES = { saved: 'Saved', saving: 'Saving…', error: 'Not saved!' };

const steps = (values: number[], unit: string) => [
  { value: 0, label: 'Off' },
  ...values.map((value) => ({ value, label: `${value}${unit}` })),
];
const GRID_STEPS = steps([0.1, 0.5, 1, 2, 5, 10], ' mm');
const ANGLE_STEPS = steps([1, 5, 15, 45, 90], '°');

export function StatusBar() {
  const count = useDocument((s) => visibleBodies(s.doc).length);
  const { snap, angleSnap, mode, message, problems, saveState, workplane, set } = useEditor();
  const { advanced, sidebar } = useLook();
  // Basic has no design tree to show the red mark in, so problems are also named here.
  const [problem] = Object.values(problems);

  return (
    <footer className="ui-status ts-status">
      <IconButton
        icon="panelLeft"
        label={withKeys(advanced ? 'Features and parts' : 'Shapes', 'sidebar')}
        on={sidebar}
        onClick={() => useLook.setState({ sidebar: !sidebar })}
      />
      <span data-testid="object-count">
        {count} object{count === 1 ? '' : 's'}
      </span>
      <span role="status" className="ts-message">{HINTS[mode] || message || (problem && `A change could not be applied: ${problem}.`)}</span>
      <div className="ui-status-end">
        {workplane !== GROUND && (
          <button className="small" onClick={() => set({ workplane: GROUND })}>Reset workplane</button>
        )}
        Grid
        <Dropdown label="Snap grid" options={GRID_STEPS} value={snap} onChange={(v) => set({ snap: v })} />
        Angle
        <Dropdown label="Snap angle" options={ANGLE_STEPS} value={angleSnap} onChange={(v) => set({ angleSnap: v })} />
        <span data-testid="save-state">{SAVE_STATES[saveState]}</span>
      </div>
    </footer>
  );
}
