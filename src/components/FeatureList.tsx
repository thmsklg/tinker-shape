import { Fragment, useState } from 'react';
import { deleteChange, deleteSelection, moveFeature, openChange, rollBack } from '../app/actions';
import { deleteSketch, editSketch, sketchOn } from '../app/sketching';
import { isChange, parentOf, visibleBodies } from '../document/features';
import { canStandAt } from '../document/operations';
import type { Body, Doc, EdgeStyle, Feature, Repeat, SketchFeature } from '../document/types';
import { Icon, Section, UI } from '../kit/react/kit';
import type { MenuItem } from '../kit/react/ui';
import { useDocument } from '../state/documentStore';
import { PLANES, useEditor } from '../state/editorStore';

export const EDGE_ICONS: Record<EdgeStyle, string> = { round: 'roundEdge', flat: 'flatEdge' };

const PATTERN_ICONS: Record<Repeat['kind'], string> = {
  line: 'patternLine',
  circle: 'patternCircle',
  mirror: 'mirror',
};

const iconOf = (feature: Feature) => {
  if (feature.kind === 'edges') return EDGE_ICONS[feature.style];
  if (feature.kind === 'transform') return 'move';
  if (feature.kind === 'group' && feature.repeat) return PATTERN_ICONS[feature.repeat.kind];
  return feature.kind;
};

const detailOf = (feature: Feature) => {
  if (feature.kind === 'edges') return `${feature.amount} mm`;
  if (feature.kind === 'transform') {
    const distance = Math.hypot(...feature.move);
    return distance ? `${+distance.toFixed(2)} mm` : '';
  }
  if (feature.kind === 'sketch') return '';
  if (feature.kind === 'extrude') return `${feature.depth} mm`;
  if (feature.kind === 'revolve') return `${feature.angle}°`;
  if (feature.kind === 'shell') return `${feature.thickness} mm`;
  if (feature.kind === 'draft') return `${feature.angle}°`;
  return feature.hole ? 'Hole' : '';
};

/** The planes every design starts with. Clicking one puts new shapes on it. */
function Planes() {
  const { workplane, mode, set } = useEditor();
  return PLANES.map(({ name, plane }) => (
    <button
      key={name}
      className="side-item ts-feature"
      aria-pressed={workplane === plane}
      title="Put new shapes on this plane"
      onClick={() => (mode === 'plane' ? void sketchOn(plane) : set({ workplane: plane }))}
    >
      <Icon name="plane" />
      <b>{name} plane</b>
      {/* Not marked like the open feature: a plane stays in use while others are open. */}
      {workplane === plane && <em>In use</em>}
    </button>
  ));
}

/** What is being dragged in the list: a step, or the bar that says how far the design is shown. */
const DRAG_TYPE = 'application/x-tinkershape-step';
const BAR = 'bar';

function menuFor(doc: Doc, feature: Feature, index: number, count: number): MenuItem[] {
  const isChecked = (at: number) => at < 0 || at >= doc.features.length || !canStandAt(doc.features, feature, at);
  const remove = () => {
    if (feature.kind === 'sketch') deleteSketch(feature.id);
    else if (isChange(feature)) deleteChange(feature.id);
    else {
      useEditor.getState().select([feature.id]);
      deleteSelection();
    }
  };
  return [
    { label: 'Roll back to before this', run: () => void rollBack(index) },
    { label: 'Roll back to after this', disabled: index === count - 1, run: () => void rollBack(index + 1) },
    '-',
    { label: 'Move up', icon: 'arrowUp', disabled: isChecked(index - 1), run: () => moveFeature(feature.id, index - 1) },
    { label: 'Move down', icon: 'arrowDown', disabled: isChecked(index + 1), run: () => moveFeature(feature.id, index + 1) },
    '-',
    { label: 'Delete', icon: 'trash', danger: true, disabled: !!parentOf(doc, feature.id), run: remove },
  ];
}

function sketchProblem({ on, adrift }: SketchFeature): string | undefined {
  if (on?.lost) return 'the face it was drawn on no longer exists';
  return adrift ? 'an edge it uses is gone, or the rest of the sketch no longer fits to it' : undefined;
}

/** One step of the design. Clicking it opens its settings. */
function FeatureRow({ feature, index, count }: { feature: Feature; index: number; count: number }) {
  const doc = useDocument((s) => s.doc);
  const isOn = useEditor((s) =>
    s.openFeature ? s.openFeature === feature.id : s.selection.includes(feature.id),
  );
  const failure = useEditor((s) => s.problems[feature.id]);
  const problem = failure ?? (feature.kind === 'sketch' ? sketchProblem(feature) : undefined);

  const open = (event: React.MouseEvent) => {
    const { select, toggle } = useEditor.getState();
    if (feature.kind === 'sketch') void editSketch(feature.id);
    else if (isChange(feature)) openChange(feature);
    else if (event.shiftKey && !parentOf(doc, feature.id)) toggle(feature.id);
    // Parts of a group are changed one at a time.
    else select([feature.id]);
  };

  return (
    <button
      className={isOn ? 'side-item ts-feature on' : 'side-item ts-feature'}
      aria-pressed={isOn}
      title={problem}
      draggable
      onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, feature.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        UI.menu(e.currentTarget, menuFor(doc, feature, index, count));
      }}
      onClick={open}
    >
      <Icon name={iconOf(feature)} />
      <b>{feature.name}</b>
      {problem ? (
        <em className="ts-problem" aria-label={`Problem: ${problem}`}>
          <Icon name="warning" />
        </em>
      ) : (
        <em>{detailOf(feature)}</em>
      )}
    </button>
  );
}

/** A step after the bar: not in the design for now. */
const LaterRow = ({ feature, index }: { feature: Feature; index: number }) => (
  <button className="side-item ts-feature ts-later" title="Roll forward to this step" onClick={() => void rollBack(index + 1)}>
    <Icon name={iconOf(feature)} />
    <b>{feature.name}</b>
  </button>
);

/** All steps, with the bar after the last one that is shown. Both can be dragged. */
function Steps() {
  const { doc, later } = useDocument();
  const [dropAt, setDropAt] = useState<number>();
  const shown = doc.features.length;
  const count = shown + later.length;

  /** The place between two rows that is closest to the pointer. */
  const placeAt = (event: React.DragEvent<HTMLElement>) => {
    const rows = [...event.currentTarget.querySelectorAll('.ts-feature')];
    const below = rows.findIndex((row) => {
      const { top, height } = row.getBoundingClientRect();
      return event.clientY < top + height / 2;
    });
    return below < 0 ? rows.length : below;
  };
  const drop = (event: React.DragEvent<HTMLElement>) => {
    const id = event.dataTransfer.getData(DRAG_TYPE);
    const place = placeAt(event);
    setDropAt(undefined);
    if (!id) return;
    event.preventDefault();
    if (id === BAR) return void rollBack(place);
    const from = doc.features.findIndex((f) => f.id === id);
    moveFeature(id, Math.min(place, shown) - (place > from ? 1 : 0));
  };
  const mark = (index: number) => dropAt === index && <i className="ts-drop" />;

  return (
    <div
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        setDropAt(placeAt(event));
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node) && setDropAt(undefined)}
      onDrop={drop}
    >
      {doc.features.map((feature, i) => (
        <Fragment key={feature.id}>
          {mark(i)}
          <FeatureRow feature={feature} index={i} count={count} />
        </Fragment>
      ))}
      {mark(shown)}
      {count > 0 && (
        <button
          className="ts-bar"
          draggable
          aria-label="Roll back bar"
          title={later.length ? 'Click to show all steps again, or drag' : 'Drag up to see the design as it was earlier'}
          onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, BAR)}
          onClick={() => later.length && void rollBack()}
        />
      )}
      {later.map((feature, i) => (
        <Fragment key={feature.id}>
          <LaterRow feature={feature} index={shown + i} />
          {mark(shown + i + 1)}
        </Fragment>
      ))}
    </div>
  );
}

function PartRow({ body }: { body: Body }) {
  const isOn = useEditor((s) => s.selection.includes(body.id));
  return (
    <button
      className={isOn ? 'side-item ts-feature on' : 'side-item ts-feature'}
      aria-pressed={isOn}
      onClick={(e) => {
        const { select, toggle } = useEditor.getState();
        if (e.shiftKey) toggle(body.id);
        else select([body.id]);
      }}
    >
      <i className="ts-part" style={{ background: body.color }} />
      <b>{body.name}</b>
    </button>
  );
}

/** The design step by step, in the order it was made, and below it the parts that came out. */
export function FeatureList() {
  const { doc, later } = useDocument();
  const parts = visibleBodies(doc).filter((b) => !b.hole);
  return (
    <>
      <Section title={`Features (${doc.features.length + later.length})`}>
        <div className="ts-list" data-testid="feature-list">
          <Planes />
          <Steps />
        </div>
      </Section>
      <Section title={`Parts (${parts.length})`}>
        <div className="ts-list" data-testid="parts">
          {parts.map((body) => (
            <PartRow key={body.id} body={body} />
          ))}
          {!parts.length && <span className="hint">No parts yet. Add a shape, or draw a sketch and extrude it.</span>}
        </div>
      </Section>
    </>
  );
}
