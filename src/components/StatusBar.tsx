import { withKeys } from '../app/shortcuts';
import { visibleBodies } from '../document/features';
import { Dropdown, IconButton } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { GROUND, useEditor, type Mode } from '../state/editorStore';
import { useSketch, type SketchTool } from '../state/sketchStore';
import { useLook } from '../state/lookStore';

const HINTS: Record<Exclude<Mode, 'sketch'>, string> = {
  workplane: 'Click a face to put the workplane there, or empty space to reset it.',
  ruler: 'Click two points to measure. Esc to finish.',
  mirror: 'Click an arrow to mirror the selection along that axis. Esc to finish.',
  align: 'Select two or more shapes (Ctrl+click), then click a dot to line them up. Esc to finish.',
  edges: 'Click a shape, then its edges. Round or chamfer them on the right. Esc to finish.',
  plane: 'Click a flat face or a plane to draw on it, or empty space for the ground. Esc to cancel.',
  shell: 'Click a shape, then the faces to leave open. Esc to finish.',
  draft: 'Click a shape, the face that keeps its size, then the faces to tilt. Esc to finish.',
  select: '',
};

const SKETCH_HINTS: Record<SketchTool, string> = {
  pick: 'Click lines and points to pick them, or drag them. The tick finishes the sketch.',
  line: 'Click from point to point. Esc ends the line.',
  corner: 'Click two opposite corners.',
  centre: 'Click the middle, then a corner.',
  circle: 'Click the middle, then how far it reaches.',
  arc: 'Click both ends, then a point the arc passes through.',
  edge: 'Click an edge of a part to draw it here too. It follows the part.',
  trim: 'Click the piece of a line, circle or arc to take away.',
  extend: 'Click a line or arc near the end that should go on to the next curve.',
  offset: 'Click a line, circle or arc, then the side and distance to draw it at once more.',
  round: 'Click a corner where two lines meet, then type the radius.',
  dimension: 'Click a line or circle, then beside it; or click two things to measure between.',
};

const faceHint = (count: number) =>
  count && `${count} face${count === 1 ? '' : 's'} selected. Ctrl+click adds more, a double click selects the whole part.`;

const steps = (values: number[], unit: string) => [
  { value: 0, label: 'Off' },
  ...values.map((value) => ({ value, label: `${value}${unit}` })),
];
export const GRID_STEPS = steps([0.1, 0.5, 1, 2, 5, 10], ' mm');
const ANGLE_STEPS = steps([1, 5, 15, 45, 90], '°');

export function StatusBar() {
  const count = useDocument((s) => visibleBodies(s.doc).length);
  const { snap, angleSnap, mode, message, problems, workplane, shapeSketch, pickedFaces, set } = useEditor();
  const { advanced, sidebar, properties, variables } = useLook();
  const sketchTool = useSketch((s) => s.tool);
  // While drawing, what went wrong matters more than what to do next.
  const sketchHint = shapeSketch && sketchTool === 'pick'
    ? 'Click lines and points to pick them, or drag them.' : SKETCH_HINTS[sketchTool];
  const hint = mode === 'sketch' ? message || sketchHint : HINTS[mode] || message || faceHint(pickedFaces.length);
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
      <span role="status" className="ts-message">{hint || (problem && `A change could not be applied: ${problem}.`)}</span>
      <div className="ui-status-end">
        {workplane !== GROUND && mode !== 'sketch' && (
          <button className="small" onClick={() => set({ workplane: GROUND })}>Reset workplane</button>
        )}
        Grid
        <Dropdown label="Snap grid" options={GRID_STEPS} value={snap} onChange={(v) => set({ snap: v })} />
        Angle
        <Dropdown label="Snap angle" options={ANGLE_STEPS} value={angleSnap} onChange={(v) => set({ angleSnap: v })} />
        {!advanced && (
          <IconButton icon="panelRight" label="Properties" on={properties} onClick={() => useLook.setState({ properties: !properties })} />
        )}
        {advanced && (
          <IconButton icon="variable" label="Variable table" on={variables} onClick={() => useLook.setState({ variables: !variables })} />
        )}
      </div>
    </footer>
  );
}
