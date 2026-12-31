import { addShape } from '../app/actions';
import { PRIMITIVES } from '../document/factory';
import type { PrimitiveKind } from '../document/types';
import { SHAPE_DRAG_TYPE } from '../editor/SceneController';
import { Icon, Section } from '../kit/react/kit';

/** A button for every kind of shape, with its name below or, in a toolbar, only as a tooltip. */
const ShapeButtons = ({ small }: { small?: boolean }) =>
  (Object.keys(PRIMITIVES) as PrimitiveKind[]).map((kind) => {
    const { label, color } = PRIMITIVES[kind];
    return (
      <button
        key={kind}
        draggable
        className={small ? 'icon' : undefined}
        aria-label={label}
        title={small ? `${label}: click to add, or drag onto the scene` : 'Click to add, or drag onto the scene'}
        onDragStart={(e) => e.dataTransfer.setData(SHAPE_DRAG_TYPE, kind)}
        onClick={() => void addShape(kind)}
      >
        <span style={{ color }}>
          <Icon name={kind} />
        </span>
        {!small && label}
      </button>
    );
  });

export const ShapeTools = () => <ShapeButtons small />;

export const ShapeLibrary = () => (
  <Section title="Shapes">
    <div className="ts-shapes">
      <ShapeButtons />
    </div>
  </Section>
);
