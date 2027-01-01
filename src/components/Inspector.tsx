import { useId } from 'react';
import { align, setText, updateBody, updateSelection } from '../app/actions';
import { PRIMITIVES } from '../document/factory';
import { canRoundEdges } from '../document/edges';
import { findBody, parentOf } from '../document/features';
import type { AlignMode } from '../document/operations';
import type { Body, Vec3 } from '../document/types';
import { Field, NumberField, Section, Segmented, Title } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { EdgeSettings } from './EdgeSettings';
import { FormulaField } from './FormulaField';
import { GearOptions, SliderRow, ThreadOptions } from './PartOptions';

/** Colours to give shapes, not colours of the interface. */
const SHAPE_COLOURS = ['#e5484d', '#f28c28', '#f5d90a', '#30a46c', '#2e8fe0', '#8e5bd9', '#9aa4b2', '#2b2f36'];
const AXES = ['X', 'Y', 'Z'] as const;
const SIZE_LABELS = ['Width', 'Depth', 'Height'];
const ALIGN_LABELS: [AlignMode, string][] = [['min', 'Low'], ['center', 'Middle'], ['max', 'High']];
const KIND_OPTIONS = [
  { value: 'solid', label: 'Solid' },
  { value: 'hole', label: 'Hole' },
];
const SMALLEST_SIZE = 0.01;
/** Flat sides a round shape gets when it stops being round, and the most that can be chosen. */
const FIRST_SIDES = 6;
const MOST_SIDES = 64;
const MOST_POINTS = 24;
/** The largest ring the radius slider reaches; a larger one can be typed as its width (mm). */
const MOST_RADIUS = 100;

const HELP = [
  'Click a shape to change it, or drag it to move it. Shift+click selects several, and so does dragging over them with Shift from empty space.',
  'Move and Rotate in the top bar show handles on the shape, also for up and down.',
  'Drag empty space to turn the view, drag with the wheel pressed to move it, and scroll to zoom.',
  'Click a size beside a shape to type a new one.',
];

function VectorFields({ body, field, labels, min }: {
  body: Body;
  field: 'position' | 'rotation' | 'size';
  labels: readonly string[];
  min?: number;
}) {
  return (
    <div className="ts-fields">
      {labels.map((label, i) => {
        const number = {
          label,
          min,
          value: body[field][i],
          onCommit: (v: number) => void updateBody(body.id, { [field]: body[field].with(i, v) as Vec3 }),
        };
        return (
          <label key={label}>
            {label}
            {/* How large and where anything else is, follows from what it is made of. */}
            {body.kind in PRIMITIVES ? <FormulaField {...number} feature={body} path={`${field}.${i}`} /> : <NumberField {...number} />}
          </label>
        );
      })}
    </div>
  );
}

function RoundSwitch({ sides, onChange }: { sides?: number; onChange(sides?: number): void }) {
  const id = useId();
  return (
    <>
      <div className="ts-row">
        <label htmlFor={id}>Truly round</label>
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="switch"
          checked={sides === undefined}
          onChange={(e) => onChange(e.target.checked ? undefined : FIRST_SIDES)}
        />
      </div>
      {sides !== undefined && (
        <SliderRow label="Sides" min={3} max={MOST_SIDES} value={sides} onChange={onChange} />
      )}
    </>
  );
}

/** What only this kind of shape has. */
function ShapeOptions({ body }: { body: Body }) {
  // Changes from one drag of a slider merge into a single undo step.
  const set = (patch: Partial<Body>) =>
    void updateBody(body.id, patch, `${body.id}-${Object.keys(patch).join()}`);
  const wallMax = Math.min(body.size[0], body.size[1]) / 2 - 0.1;

  return (
    <>
      {body.kind === 'text' && (
        <Field label="Text" maxLength={60} value={body.text} onCommit={(text) => void setText(body.id, text)} />
      )}
      {body.kind === 'ring' && (
        <>
          <SliderRow label="Radius" min={1} max={Math.max(MOST_RADIUS, body.size[0] / 2)} step={0.5} value={body.size[0] / 2} onChange={(r) => set({ size: [2 * r, 2 * r, body.size[2]] })} />
          <SliderRow label="Wall" min={0.1} max={Math.max(wallMax, 0.1)} step={0.1} value={body.thickness} onChange={(thickness) => set({ thickness })} />
        </>
      )}
      {body.kind === 'torus' && (
        <SliderRow label="Tube" min={0.1} max={Math.max(wallMax, 0.1)} step={0.1} value={body.thickness} onChange={(thickness) => set({ thickness })} />
      )}
      {body.kind === 'cone' && (
        <SliderRow label="Top %" min={0} max={100} value={body.topRatio * 100} onChange={(v) => set({ topRatio: v / 100 })} />
      )}
      {(body.kind === 'pyramid' || body.kind === 'polygon') && (
        <SliderRow label="Sides" min={3} max={MOST_SIDES} value={body.sides} onChange={(sides) => set({ sides })} />
      )}
      {body.kind === 'star' && (
        <>
          <SliderRow label="Points" min={3} max={MOST_POINTS} value={body.points} onChange={(points) => set({ points })} />
          <SliderRow label="Inner %" min={10} max={95} value={body.innerRatio * 100} onChange={(v) => set({ innerRatio: v / 100 })} />
        </>
      )}
      {(body.kind === 'thread' || body.kind === 'nut') && <ThreadOptions body={body} />}
      {body.kind === 'gear' && <GearOptions body={body} />}
      {(body.kind === 'cylinder' || body.kind === 'cone' || body.kind === 'ring') && (
        <RoundSwitch sides={body.sides} onChange={(sides) => set({ sides })} />
      )}
    </>
  );
}

function Look({ bodies }: { bodies: Body[] }) {
  const isHole = bodies.every((b) => b.hole);
  const isMixed = !isHole && bodies.some((b) => b.hole);
  return (
    <>
      <Segmented
        label="Solid or hole"
        options={KIND_OPTIONS}
        value={isMixed ? '' : isHole ? 'hole' : 'solid'}
        onChange={(v) => updateSelection({ hole: v === 'hole' })}
      />
      <div className="swatches ts-colours">
        {SHAPE_COLOURS.map((color) => (
          <button
            key={color}
            type="button"
            title={color}
            aria-label={`Colour ${color}`}
            className={bodies.every((b) => b.color === color) ? 'swatch on' : 'swatch'}
            style={{ '--c': color } as React.CSSProperties}
            onClick={() => updateSelection({ color, hole: false })}
          />
        ))}
        <label className="swatch custom" title="Any colour">
          <input
            aria-label="Any colour"
            type="color"
            value={bodies[0].color}
            onChange={(e) => updateSelection({ color: e.target.value, hole: false }, 'color')}
          />
        </label>
      </div>
    </>
  );
}

const AlignButtons = () => (
  <Section title="Line up">
    {AXES.map((axis, i) => (
      <div key={axis} className="ts-align-row">
        <span>{axis}</span>
        {ALIGN_LABELS.map(([mode, label]) => (
          <button key={mode} aria-label={`Align ${axis} ${mode}`} onClick={() => void align(i as 0 | 1 | 2, mode)}>
            {label}
          </button>
        ))}
      </div>
    ))}
  </Section>
);

/** The name of the selected shape, to be changed, or how many are selected. */
export function SelectionTitle() {
  const doc = useDocument((s) => s.doc);
  const bodies = useEditor((s) => s.selection).flatMap((id) => findBody(doc, id) ?? []);
  if (bodies.length !== 1) return <h2>{bodies.length} shapes</h2>;
  const [body] = bodies;
  const rename = (name: string) => name.trim() && void updateBody(body.id, { name: name.trim() });
  return (
    <div className="ts-part-name">
      <Title key={body.id} label="Name" value={body.name} onCommit={rename} />
    </div>
  );
}

/** The settings of whatever is selected. Where they are shown depends on the mode. */
export function Inspector() {
  const doc = useDocument((s) => s.doc);
  const selection = useEditor((s) => s.selection);
  const bodies = selection.flatMap((id) => findBody(doc, id) ?? []);
  const body = bodies.length === 1 ? bodies[0] : undefined;
  const group = body && parentOf(doc, body.id);

  return (
    <>
        {!bodies.length && (
          <>
            <h3>Properties</h3>
            {HELP.map((text) => (
              <p key={text} className="hint">{text}</p>
            ))}
          </>
        )}
        {bodies.length > 0 && <Look bodies={bodies} />}
        {bodies.length > 1 && <AlignButtons />}
        {body && (
          // A new body gets new fields, so nothing half-typed moves over to it.
          <div key={body.id} className="ts-sections">
            <Section title="Size (mm)">
              <VectorFields body={body} field="size" labels={SIZE_LABELS} min={SMALLEST_SIZE} />
              <ShapeOptions body={body} />
            </Section>
            {canRoundEdges(body) && (
              <Section title="Edges (mm)">
                <EdgeSettings doc={doc} body={body} />
              </Section>
            )}
            <Section title={group ? `Position in ${group.name}` : 'Position (mm)'}>
              <VectorFields body={body} field="position" labels={AXES} />
            </Section>
            <Section title="Rotation (°)">
              <VectorFields body={body} field="rotation" labels={AXES} />
            </Section>
          </div>
        )}
    </>
  );
}
