import { addShape } from '../app/actions';
import { PRIMITIVES, SKETCH_SHAPE_COLOUR } from '../document/factory';
import type { PrimitiveKind } from '../document/types';
import { SHAPE_DRAG_TYPE, SKETCH_DRAG_TYPE } from '../editor/SceneController';
import { Icon, Section } from '../kit/react/kit';
import { useEditor } from '../state/editorStore';
import type { Tool } from './ToolGroups';

const KINDS = Object.keys(PRIMITIVES) as PrimitiveKind[];

/** All shapes in one menu, for a toolbar where sketches come first. */
export const SHAPES_TOOL: Tool = {
  id: 'shapes',
  icon: 'box',
  label: 'Shapes: add a ready-made one',
  items: KINDS.map((kind) => ({ label: PRIMITIVES[kind].label, icon: kind, run: () => void addShape(kind) })),
};

/** A shape added in the middle of drawing would pull the editor out from under the sketch. */
function isBusyDrawing(): boolean {
  const { mode, notify } = useEditor.getState();
  if (mode === 'sketch') notify('Finish the open sketch first.');
  return mode === 'sketch';
}

/** A button for every kind of shape, with its name below. */
export const ShapeLibrary = () => (
  <Section title="Shapes">
    <div className="ts-shapes">
      {KINDS.map((kind) => {
        const { label, color } = PRIMITIVES[kind];
        return (
          <button
            key={kind}
            draggable
            aria-label={label}
            title="Click to add, or drag onto the scene"
            onDragStart={(e) => e.dataTransfer.setData(SHAPE_DRAG_TYPE, kind)}
            onClick={() => !isBusyDrawing() && void addShape(kind)}
          >
            <span style={{ color }}>
              <Icon name={kind} />
            </span>
            {label}
          </button>
        );
      })}
      <button
        className="ts-shape-wide"
        draggable
        aria-label="Sketch extrusion"
        title="Drag onto a flat face of a shape, then draw its outline"
        onDragStart={(e) => e.dataTransfer.setData(SKETCH_DRAG_TYPE, '')}
        onClick={() => isBusyDrawing() || useEditor.getState().notify('Drag Sketch extrusion onto a flat face of a shape.')}
      >
        <span style={{ color: SKETCH_SHAPE_COLOUR }}>
          <Icon name="extrude" />
        </span>
        Sketch extrusion
      </button>
    </div>
  </Section>
);
