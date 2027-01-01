import { addShape } from '../app/actions';
import { PRIMITIVES } from '../document/factory';
import type { PrimitiveKind } from '../document/types';
import { SHAPE_DRAG_TYPE } from '../editor/SceneController';
import { Icon, Section } from '../kit/react/kit';
import type { Tool } from './ToolGroups';

const KINDS = Object.keys(PRIMITIVES) as PrimitiveKind[];

/** All shapes in one menu, for a toolbar where sketches come first. */
export const SHAPES_TOOL: Tool = {
  id: 'shapes',
  icon: 'box',
  label: 'Shapes: add a ready-made one',
  items: KINDS.map((kind) => ({ label: PRIMITIVES[kind].label, icon: kind, run: () => void addShape(kind) })),
};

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
            onClick={() => void addShape(kind)}
          >
            <span style={{ color }}>
              <Icon name={kind} />
            </span>
            {label}
          </button>
        );
      })}
    </div>
  </Section>
);
