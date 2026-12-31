import { parentOf, visibleBodies } from '../document/features';
import type { Body, EdgeStyle, Feature } from '../document/types';
import { Icon, Section } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { PLANES, useEditor } from '../state/editorStore';

export const EDGE_ICONS: Record<EdgeStyle, string> = { round: 'roundEdge', flat: 'flatEdge' };

const iconOf = (feature: Feature) =>
  feature.kind === 'edges' ? EDGE_ICONS[feature.style] : feature.kind;

const detailOf = (feature: Feature) => {
  if (feature.kind === 'edges') return `${feature.amount} mm`;
  return feature.hole ? 'Hole' : '';
};

/** The planes every design starts with. Clicking one puts new shapes on it. */
function Planes() {
  const { workplane, set } = useEditor();
  return PLANES.map(({ name, plane }) => (
    <button
      key={name}
      className="side-item ts-feature"
      aria-pressed={workplane === plane}
      title="Put new shapes on this plane"
      onClick={() => set({ workplane: plane })}
    >
      <Icon name="plane" />
      <b>{name} plane</b>
      {/* Not marked like the open feature: a plane stays in use while others are open. */}
      {workplane === plane && <em>In use</em>}
    </button>
  ));
}

/** One step of the design. Clicking it opens its settings. */
function FeatureRow({ feature }: { feature: Feature }) {
  const doc = useDocument((s) => s.doc);
  const isOn = useEditor((s) =>
    s.openEdges ? s.openEdges === feature.id : s.selection.includes(feature.id),
  );
  const problem = useEditor((s) => s.problems[feature.id]);

  const open = (event: React.MouseEvent) => {
    const { select, toggle, set } = useEditor.getState();
    if (feature.kind === 'edges') {
      select([feature.target]);
      set({ openEdges: feature.id, mode: 'select' });
    } else if (event.shiftKey && !parentOf(doc, feature.id)) toggle(feature.id);
    // Parts of a group are changed one at a time.
    else select([feature.id]);
  };

  return (
    <button
      className={isOn ? 'side-item ts-feature on' : 'side-item ts-feature'}
      aria-pressed={isOn}
      title={problem}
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
  const doc = useDocument((s) => s.doc);
  const parts = visibleBodies(doc).filter((b) => !b.hole);
  return (
    <>
      <Section title={`Features (${doc.features.length})`}>
        <div className="ts-list" data-testid="feature-list">
          <Planes />
          {doc.features.map((feature) => (
            <FeatureRow key={feature.id} feature={feature} />
          ))}
        </div>
      </Section>
      <Section title={`Parts (${parts.length})`}>
        <div className="ts-list" data-testid="parts">
          {parts.map((body) => (
            <PartRow key={body.id} body={body} />
          ))}
          {!parts.length && <span className="hint">No parts yet. Add a shape from the toolbar.</span>}
        </div>
      </Section>
    </>
  );
}
