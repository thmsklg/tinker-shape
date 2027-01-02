import { useEffect } from 'react';
import { finishShapeSketch } from '../app/making';
import { cancelShapeSketch, finishSketch, removePicked } from '../app/sketching';
import { profileOf } from '../document/sketch';
import { Dropdown, IconButton, Segmented } from '../kit/react/kit';
import { useEditor } from '../state/editorStore';
import { useSketch } from '../state/sketchStore';
import { useOpenSketch } from './SketchSettings';
import { GRID_STEPS } from './StatusBar';

const TOOLS = [
  { value: 'line' as const, label: 'Line' },
  { value: 'pick' as const, label: 'Move' },
];

/** The editor of the Sketch extrusion shape, floating over the view. */
export function ShapeSketch() {
  const sketch = useOpenSketch();
  const snap = useEditor((s) => s.snap);
  const { tool, picked, use } = useSketch();
  // Undo can take the sketch away, and another design can be opened while it is drawn.
  useEffect(() => {
    if (sketch) return;
    finishSketch();
    useEditor.getState().set({ shapeSketch: undefined });
  }, [sketch]);
  if (!sketch) return null;
  const { problem } = profileOf(sketch);

  return (
    <section className="ts-dialog" data-testid="shape-sketch" aria-label="Sketch extrusion">
      <header className="ts-row">
        <h2>Sketch extrusion</h2>
      </header>
      <div className="ts-scroll">
        <div className="ts-sections">
          <span className="hint">
            {problem
              ? 'Click from point to point until the outline is closed. Esc ends a line, or cancels.'
              : 'The outline is closed. Enter creates the shape, Esc cancels.'}
          </span>
          <div className="ts-row">
            <Segmented label="Tool" options={TOOLS} value={tool} onChange={use} />
            <IconButton icon="trash" label="Delete what is picked" disabled={!picked.length} onClick={() => removePicked()} />
          </div>
          <div className="ts-row">
            Snap grid
            <Dropdown label="Grid of the sketch" options={GRID_STEPS} value={snap} onChange={(v) => useEditor.getState().set({ snap: v })} />
          </div>
          <div className="ts-row">
            <button className="primary" disabled={!!problem} onClick={finishShapeSketch}>
              Create
            </button>
            <button onClick={cancelShapeSketch}>Cancel</button>
          </div>
        </div>
      </div>
    </section>
  );
}
