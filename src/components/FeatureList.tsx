import { Fragment, useState } from 'react';
import { deleteChange, deleteSelection, GROUP_NAMES, moveFeature, openChange, rollBack } from '../app/actions';
import { addsToSelection } from '../app/shortcuts';
import { show } from '../app/showing';
import { deleteSketch, editSketch } from '../app/sketching';
import { EDGE_STYLES } from '../document/factory';
import { isChange, madeFrom, parentOf, visibleBodies } from '../document/features';
import { canStandAt } from '../document/operations';
import type { Body, Doc, EdgeStyle, Feature, Repeat, SketchFeature } from '../document/types';
import { Icon, Section, UI } from '../kit/react/kit';
import type { MenuItem } from '../kit/react/ui';
import { useDocument } from '../state/documentStore';
import { isShown, useEditor } from '../state/editorStore';
import { DefaultGeometry } from './DefaultGeometry';
import { Found, ListEntry } from './ListEntry';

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

/** What a feature is, in the words of the toolbar. The filter finds it by this too. */
const typeOf = (feature: Feature): string => {
  if (feature.kind === 'edges') return EDGE_STYLES[feature.style];
  if (feature.kind === 'group') return GROUP_NAMES[feature.op];
  return feature.kind;
};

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
    { label: 'Roll to here', disabled: index === count - 1, run: () => void rollBack(index + 1) },
    { label: 'Roll to end', disabled: doc.features.length === count, run: () => void rollBack() },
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
function FeatureRow({ feature, index, count, filter }: { feature: Feature; index: number; count: number; filter: string }) {
  const doc = useDocument((s) => s.doc);
  const isOn = useEditor((s) =>
    s.openFeature ? s.openFeature === feature.id : s.selection.includes(feature.id),
  );
  const isOnView = useEditor((s) => isShown(s, feature.id, !madeFrom(doc, feature.id).length));
  const failure = useEditor((s) => s.problems[feature.id]);
  const problem = failure ?? (feature.kind === 'sketch' ? sketchProblem(feature) : undefined);

  const open = (event: React.MouseEvent) => {
    const { select, toggle } = useEditor.getState();
    if (feature.kind === 'sketch') void editSketch(feature.id);
    else if (isChange(feature)) openChange(feature);
    else if (addsToSelection(event) && !parentOf(doc, feature.id)) toggle(feature.id);
    // Parts of a group are changed one at a time.
    else select([feature.id]);
  };

  const row = (
    <button
      className={`side-item ts-feature${isOn ? ' on' : ''}${problem ? ' ts-failed' : ''}`}
      aria-pressed={isOn}
      title={problem}
      draggable={!filter}
      onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, feature.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        UI.menu(e.currentTarget, menuFor(doc, feature, index, count));
      }}
      onClick={open}
    >
      <Icon name={iconOf(feature)} />
      <Found name={feature.name} filter={filter} />
      {problem ? (
        <em className="ts-problem" aria-label={`Problem: ${problem}`}>
          <Icon name="warning" />
        </em>
      ) : (
        <em>{detailOf(feature)}</em>
      )}
    </button>
  );
  // Only a sketch is something to look at by itself; the others are seen in the parts.
  return feature.kind === 'sketch' ? <ListEntry id={feature.id} name={feature.name} isOn={isOnView}>{row}</ListEntry> : row;
}

/** A step after the bar: not in the design for now. */
const LaterRow = ({ feature, index, filter }: { feature: Feature; index: number; filter: string }) => (
  <button className="side-item ts-feature ts-later" title="Roll forward to this step" onClick={() => void rollBack(index + 1)}>
    <Icon name={iconOf(feature)} />
    <Found name={feature.name} filter={filter} />
  </button>
);

/** What the list is narrowed down to. */
interface Filter {
  filter: string;
  matches(...words: string[]): boolean;
}

/** All steps, with the bar after the last one that is shown. Both can be dragged. */
function Steps({ filter, matches }: Filter) {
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
  if (filter) {
    const isFound = (feature: Feature) => matches(feature.name, typeOf(feature));
    return (
      <>
        {doc.features.map((f, i) => isFound(f) && <FeatureRow key={f.id} feature={f} index={i} count={count} filter={filter} />)}
        {later.map((f, i) => isFound(f) && <LaterRow key={f.id} feature={f} index={shown + i} filter={filter} />)}
      </>
    );
  }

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
          <FeatureRow feature={feature} index={i} count={count} filter="" />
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
          onKeyDown={(e) => {
            const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
            if (!by) return;
            // The arrow keys would turn the view too.
            e.preventDefault();
            e.stopPropagation();
            void rollBack(Math.min(Math.max(shown + by, 0), count));
          }}
        />
      )}
      {later.map((feature, i) => (
        <Fragment key={feature.id}>
          <LaterRow feature={feature} index={shown + i} filter="" />
          {mark(shown + i + 1)}
        </Fragment>
      ))}
    </div>
  );
}

function PartRow({ body, filter }: { body: Body; filter: string }) {
  const isOn = useEditor((s) => s.selection.includes(body.id));
  const isOnView = useEditor((s) => isShown(s, body.id));
  return (
    <ListEntry id={body.id} name={body.name} isOn={isOnView}>
      <button
        className={isOn ? 'side-item ts-feature on' : 'side-item ts-feature'}
        aria-pressed={isOn}
        onContextMenu={(e) => {
          e.preventDefault();
          UI.menu(e.currentTarget, [{ label: isOnView ? 'Hide' : 'Show', run: () => show([body.id], !isOnView) }]);
        }}
        onClick={(e) => {
          const { select, toggle } = useEditor.getState();
          if (addsToSelection(e)) toggle(body.id);
          else select([body.id]);
        }}
      >
        <i className="ts-part" style={{ background: body.color }} />
        <Found name={body.name} filter={filter} />
      </button>
    </ListEntry>
  );
}

/** The design step by step, in the order it was made, and at the bottom the parts that came out. */
export function FeatureList() {
  const { doc, later } = useDocument();
  const [text, setText] = useState('');
  const filter = text.trim();
  const matches = (...words: string[]) => words.some((word) => word.toLowerCase().includes(filter.toLowerCase()));
  const parts = visibleBodies(doc).filter((b) => !b.hole);
  return (
    <div className="ts-panes">
      <div className="ts-filter">
        <Icon name="filter" />
        <input
          aria-label="Filter by name or type"
          placeholder="Filter by name or type"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setText('')}
        />
      </div>
      <div className="ui-fade ts-scroll">
        <Section title={`Features (${doc.features.length + later.length})`}>
          <div data-testid="feature-list">
            <DefaultGeometry filter={filter} matches={matches} />
            <div className="ts-list">
              <Steps filter={filter} matches={matches} />
            </div>
          </div>
        </Section>
      </div>
      <div className="ui-fade ts-scroll ts-parts">
        <Section title={`Parts (${parts.length})`}>
          <div className="ts-list" data-testid="parts">
            {parts.map((body) => matches(body.name, 'Part') && <PartRow key={body.id} body={body} filter={filter} />)}
            {!parts.length && <span className="hint">No parts yet. Draw a sketch and extrude it, or add a shape.</span>}
          </div>
        </Section>
      </div>
    </div>
  );
}
