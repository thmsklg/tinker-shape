import { addShape } from '../app/actions';
import { PRIMITIVES } from '../document/factory';
import type { PrimitiveKind } from '../document/types';
import { SHAPE_DRAG_TYPE } from '../editor/SceneController';
import { Icon, Section } from '../kit/react/kit';
import type { Tool } from './ToolGroups';

const KINDS = Object.keys(PRIMITIVES) as PrimitiveKind[];

/** A tool for every kind of shape, for a toolbar. */
export const SHAPE_TOOLS: Tool[] = KINDS.map((kind) => {
  const { label, color } = PRIMITIVES[kind];
  return {
    id: kind,
    icon: kind,
    label: `${label}: click to add, or drag onto the scene`,
    color,
    drag: { type: SHAPE_DRAG_TYPE, data: kind },
    run: () => void addShape(kind),
  };
});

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
